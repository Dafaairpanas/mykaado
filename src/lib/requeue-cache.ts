const REQUEUE_CACHE_STORAGE_KEY = "mykaado_requeue_cache_v1";
const ACTIVE_SESSION_STORAGE_KEY = "mykaado_active_flashcard_session_v1";

export type RequeueCacheMap = Record<string, number>;

export function setFlashcardSessionActive(active: boolean): void {
  try {
    if (active) {
      localStorage.setItem(ACTIVE_SESSION_STORAGE_KEY, "true");
    } else {
      localStorage.removeItem(ACTIVE_SESSION_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasActiveFlashcardSession(): boolean {
  try {
    if (localStorage.getItem(ACTIVE_SESSION_STORAGE_KEY) !== "true") return false;
    return Boolean(
      localStorage.getItem("mykaado_flashcard_config") ||
        localStorage.getItem("mykaado_selected_decks") ||
        localStorage.getItem("mykaado_custom_cards")
    );
  } catch {
    return false;
  }
}

export function getCardRequeueKey(card: any): string {
  if (!card) return "";
  return (
    card.id ||
    card.title ||
    card.kanji ||
    card.kana ||
    JSON.stringify(card)
  );
}

export function loadRequeueCache(): RequeueCacheMap {
  try {
    const raw = localStorage.getItem(REQUEUE_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};

    const clean: RequeueCacheMap = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0) {
        clean[key] = Math.floor(value);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveRequeueCache(cache: RequeueCacheMap): void {
  try {
    localStorage.setItem(REQUEUE_CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Updates the persisted remaining requeue count for a card.
 * `consumed`: 1 if the reviewed card was already a requeued copy, else 0.
 * `added`: 3 (Again), 2 (Hard), 1 (Good), or 0 (Easy).
 */
export function updateRequeueCacheEntry(
  cardKey: string,
  consumed: number,
  added: number
): number {
  if (!cardKey) return 0;
  const cache = loadRequeueCache();
  const prev = cache[cardKey] || 0;
  const next = Math.max(0, prev - consumed) + Math.max(0, added);

  if (next > 0) {
    cache[cardKey] = next;
  } else {
    delete cache[cardKey];
  }
  saveRequeueCache(cache);
  return next;
}
