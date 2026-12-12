import { appDb } from "./indexeddb";
import { db } from "./db";
import type { BunpouItem, KanjiItem, KotobaItem } from "@/types";

export interface DeckSource {
  id: string;
  title: string;
  type: "kotoba" | "kanji" | "bunpou" | "renshuu";
  chapters: { id: string; label: string; sub?: string }[];
}

export const KOTOBA_SOURCES: DeckSource[] = [
  {
    id: "minna",
    title: "Minna no Nihongo",
    type: "kotoba",
    chapters: Array.from({ length: 50 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `minna_${num}`,
        label: `Bab ${num}`
      };
    })
  },
  {
    id: "irodori_a1",
    title: "Irodori A1",
    type: "kotoba",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `ir_a1_${num}`,
        label: `Bab ${num}`
      };
    })
  },
  {
    id: "irodori_a2_1",
    title: "Irodori A2-1",
    type: "kotoba",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `ir_a2_1_${num}`,
        label: `Bab ${num}`
      };
    })
  },
  {
    id: "irodori_a2_2",
    title: "Irodori A2-2",
    type: "kotoba",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `ir_a2_2_${num}`,
        label: `Bab ${num}`
      };
    })
  },
  {
    id: "n3",
    title: "Sou N3",
    type: "kotoba",
    chapters: Array.from({ length: 35 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `n3_${num}`,
        label: `Bab ${num}`
      };
    })
  }
];

export const KANJI_SOURCES: DeckSource[] = [
  {
    id: "kanji_level",
    title: "Kanji by Level",
    type: "kanji",
    chapters: [
      { id: "kj_n5", label: "JLPT N5" },
      { id: "kj_n4", label: "JLPT N4" },
      { id: "kj_n3", label: "JLPT N3" },
      { id: "kj_n2", label: "JLPT N2" },
      { id: "kj_n1", label: "JLPT N1" },
      { id: "kj_irodori", label: "Irodori Dasar" },
      { id: "kj_iroa1", label: "Irodori A1" },
      { id: "kj_iroa2_1", label: "Irodori A2-1" },
      { id: "kj_iroa2_2", label: "Irodori A2-2" },
      { id: "kj_kanjirodori", label: "Kanji Irodori" },
      { id: "kj_marugoto", label: "Marugoto" }
    ]
  }
];

export const BUNPOU_SOURCES: DeckSource[] = [
  {
    id: "bunpou_irodori_a1",
    title: "Irodori A1",
    type: "bunpou",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `bp_irodori_a1_${num}`,
        label: `A1 Bab ${num}`
      };
    })
  },
  {
    id: "bunpou_irodori_a2_1",
    title: "Irodori A2-1",
    type: "bunpou",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `bp_irodori_a2_1_${num}`,
        label: `A2-1 Bab ${num}`
      };
    })
  },
  {
    id: "bunpou_irodori_a2_2",
    title: "Irodori A2-2",
    type: "bunpou",
    chapters: Array.from({ length: 18 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `bp_irodori_a2_2_${num}`,
        label: `A2-2 Bab ${num}`
      };
    })
  },
  {
    id: "bunpou_minna",
    title: "Minna no Nihongo",
    type: "bunpou",
    chapters: Array.from({ length: 50 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `bp_minna_${num}`,
        label: `Bab ${num}`
      };
    })
  },
  {
    id: "bunpou_n3",
    title: "Sou N3",
    type: "bunpou",
    chapters: Array.from({ length: 35 }, (_, i) => {
      const num = String(i + 1).padStart(2, '0');
      return {
        id: `bp_n3_${num}`,
        label: `Bab ${num}`
      };
    })
  }
];

export const RENSHUU_SOURCES: DeckSource[] = [
  {
    id: "renshuu_jft",
    title: "JFT-Basic Simulations",
    type: "renshuu",
    chapters: [
      { id: "batch-01", label: "Paket 01 (Demo)" },
      { id: "n4-paket-01", label: "Tes Level N4" },
      { id: "n5-paket-01", label: "Tes Level N5" }
    ]
  }
];

export const SSW_SOURCES: DeckSource[] = [];

interface OfflineMemorySnapshot {
  kotoba: KotobaItem[];
  kanji: KanjiItem[];
  bunpou: BunpouItem[];
  kotobaByKey: Map<string, KotobaItem[]>; // `${source}::${chapter}`
  bunpouByKey: Map<string, BunpouItem[]>; // `${source}::${chapter}`
  kanjiByDeckId: Map<string, KanjiItem[]>;
}

let memorySnapshot: OfflineMemorySnapshot | null = null;
let snapshotLoadPromise: Promise<OfflineMemorySnapshot | null> | null = null;
let cachedAllCardsMap: Map<string, any> | null = null;
let cachedAllKotobaList: UniversalKotobaItem[] | null = null;

/**
 * Hapus seluruh cache RAM agar bacaan berikutnya otomatis mengambil data terbaru dari Dexie IndexedDB.
 */
export function invalidateDataCache(): void {
  memorySnapshot = null;
  snapshotLoadPromise = null;
  cachedAllCardsMap = null;
  cachedAllKotobaList = null;
}

function buildSnapshot(kotoba: KotobaItem[], kanji: KanjiItem[], bunpou: BunpouItem[]): OfflineMemorySnapshot {
  const kotobaByKey = new Map<string, KotobaItem[]>();
  for (const k of kotoba) {
    const key = `${k.source || "minna"}::${k.chapter || ""}`;
    let list = kotobaByKey.get(key);
    if (!list) {
      list = [];
      kotobaByKey.set(key, list);
    }
    list.push(k);
  }

  const bunpouByKey = new Map<string, BunpouItem[]>();
  for (const b of bunpou) {
    const key = `${b.source || ""}::${b.chapter || ""}`;
    let list = bunpouByKey.get(key);
    if (!list) {
      list = [];
      bunpouByKey.set(key, list);
    }
    list.push(b);
  }

  const kanjiBuckets: Record<string, KanjiItem[]> = {
    kj_n5: [],
    kj_n4: [],
    kj_n3: [],
    kj_n2: [],
    kj_n1: [],
    kj_irodori: [],
    kj_iroa1: [],
    kj_iroa2_1: [],
    kj_iroa2_2: [],
    kj_kanjirodori: [],
    kj_marugoto: [],
  };

  for (const kj of kanji) {
    const id = kj.id || "";
    if (kj.level === "N5" && !id.includes("irodori")) kanjiBuckets.kj_n5.push(kj);
    if (kj.level === "N4") kanjiBuckets.kj_n4.push(kj);
    if (kj.level === "N3" && !id.includes("irodori")) kanjiBuckets.kj_n3.push(kj);
    if (kj.level === "N2" && !id.includes("irodori")) kanjiBuckets.kj_n2.push(kj);
    if (kj.level === "N1" && !id.includes("irodori")) kanjiBuckets.kj_n1.push(kj);
    if (id.startsWith("irodorikanjidasar")) kanjiBuckets.kj_irodori.push(kj);
    if (id.startsWith("kj-ir-a1")) kanjiBuckets.kj_iroa1.push(kj);
    if (id.startsWith("kj-ir-a2-1")) kanjiBuckets.kj_iroa2_1.push(kj);
    if (id.startsWith("kj-ir-a2-2")) kanjiBuckets.kj_iroa2_2.push(kj);
    if (id.startsWith("ir-a2-1-99")) kanjiBuckets.kj_kanjirodori.push(kj);
    if (id.startsWith("kj-mg")) kanjiBuckets.kj_marugoto.push(kj);
  }

  const kanjiByDeckId = new Map<string, KanjiItem[]>(Object.entries(kanjiBuckets));
  return { kotoba, kanji, bunpou, kotobaByKey, bunpouByKey, kanjiByDeckId };
}

/**
 * Muat & indeks semua konten Dexie ke RAM satu kali secara paralel (<20ms) agar semua filter & pencarian instan.
 */
export async function warmDataCacheFromDexie(): Promise<OfflineMemorySnapshot | null> {
  if (memorySnapshot) return memorySnapshot;
  if (snapshotLoadPromise) return snapshotLoadPromise;

  snapshotLoadPromise = (async () => {
    try {
      const [kotoba, kanji, bunpou] = await Promise.all([
        db.kotoba.toArray(),
        db.kanji.toArray(),
        db.bunpou.toArray(),
      ]);
      if (kotoba.length === 0 && kanji.length === 0 && bunpou.length === 0) {
        return null;
      }
      memorySnapshot = buildSnapshot(kotoba, kanji, bunpou);
      return memorySnapshot;
    } catch (err) {
      console.warn("[DataLoader] Gagal warm cache dari Dexie:", err);
      return null;
    } finally {
      snapshotLoadPromise = null;
    }
  })();

  return snapshotLoadPromise;
}

// Helper to fetch cards for selected decks (O(1) lookup via RAM snapshot backed by Dexie)
export async function fetchSelectedDecks(selectedChapterIds: string[]) {
  if (!selectedChapterIds || selectedChapterIds.length === 0) return [];

  try {
    const snap = await warmDataCacheFromDexie();
    if (snap) {
      const results: any[] = [];

      for (const chId of selectedChapterIds) {
        if (chId.startsWith("ir_a1_")) {
          const items = snap.kotobaByKey.get(`irodori_a1::Bab ${chId.replace("ir_a1_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("ir_a2_1_")) {
          const items = snap.kotobaByKey.get(`irodori_a2_1::Bab ${chId.replace("ir_a2_1_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("ir_a2_2_")) {
          const items = snap.kotobaByKey.get(`irodori_a2_2::Bab ${chId.replace("ir_a2_2_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("minna_")) {
          const items = snap.kotobaByKey.get(`minna::Bab ${chId.replace("minna_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("n3_")) {
          const items = snap.kotobaByKey.get(`n3::Bab ${chId.replace("n3_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("bp_minna_")) {
          const items = snap.bunpouByKey.get(`minna::Bab ${chId.replace("bp_minna_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("bp_n3_")) {
          const items = snap.bunpouByKey.get(`n3::Bab ${chId.replace("bp_n3_", "")}`);
          if (items) results.push(...items);
        } else if (chId.startsWith("bp_irodori_a1_")) {
          const items = snap.bunpouByKey.get(`irodori::Bab ${chId.replace("bp_irodori_a1_", "")}`);
          if (items) results.push(...items.filter(b => b.level === "A1"));
        } else if (chId.startsWith("bp_irodori_a2_1_")) {
          const items = snap.bunpouByKey.get(`irodori::Bab ${chId.replace("bp_irodori_a2_1_", "")}`);
          if (items) results.push(...items.filter(b => (b.level || "").includes("A2.1")));
        } else if (chId.startsWith("bp_irodori_a2_2_")) {
          const items = snap.bunpouByKey.get(`irodori::Bab ${chId.replace("bp_irodori_a2_2_", "")}`);
          if (items) results.push(...items.filter(b => (b.level || "").includes("A2.2")));
        } else if (chId.startsWith("bp_irodori_")) {
          const items = snap.bunpouByKey.get(`irodori::Bab ${chId.replace("bp_irodori_", "")}`);
          if (items) results.push(...items);
        } else {
          const kjItems = snap.kanjiByDeckId.get(chId);
          if (kjItems) results.push(...kjItems);
        }
      }

      return results;
    }
  } catch (err) {
    console.warn("IndexedDB fast path failed, using fallback:", err);
  }

  return [];
}

/**
 * Ekspansi item Bunpou menjadi kartu flashcard berbasis kalimat contoh (jp <-> id)
 */
export function expandBunpouItemsToExampleCards(bunpouItems: any[]) {
  const expanded: any[] = [];
  for (const item of bunpouItems) {
    const examples = Array.isArray(item.examples) ? item.examples : [];
    const formulaText = item.formula_template || item.formula || "";
    const patternHint = `Pola: ${item.title || ""}${formulaText ? ` (${formulaText})` : ""}`;
    examples.forEach((ex: any, idx: number) => {
      const jp = (ex?.jp || "").trim();
      const id = (ex?.id || "").trim();
      if (!jp || !id) return;
      expanded.push({
        id: `${item.id}__ex_${idx}`,
        kanji: jp,
        kana: jp,
        meaning: id,
        chapter: item.chapter || "",
        source: item.source || "minna",
        level: item.level || "",
        priority: 1,
        notes: patternHint,
        data4: patternHint,
        patternTitle: item.title || "",
        type: "bunpou_example" as const,
      });
    });
  }
  return expanded;
}

/**
 * Ambil seluruh kalimat contoh Bunpou dari bab-bab terpilih
 */
export async function fetchBunpouExampleCards(selectedChapterIds: string[]) {
  const bunpouItems = await fetchSelectedDecks(selectedChapterIds);
  return expandBunpouItemsToExampleCards(bunpouItems);
}

// Helper to fetch all cards as a map (useful for history lookups)
export async function fetchAllCardsMap(): Promise<Map<string, any>> {
  if (cachedAllCardsMap && cachedAllCardsMap.size > 0) {
    return cachedAllCardsMap;
  }

  const map = new Map<string, any>();

  // 1. Fast path: read from RAM snapshot / Dexie DB (db.kotoba, db.kanji, db.custom_cards, db.bunpou)
  try {
    const [snap, allCustom] = await Promise.all([
      warmDataCacheFromDexie(),
      db.custom_cards.toArray(),
    ]);
    if (snap) {
      for (const k of snap.kotoba) {
        if (k && k.id) map.set(k.id, k);
      }
      for (const kj of snap.kanji) {
        if (kj && kj.id) map.set(kj.id, kj);
      }
      for (const b of snap.bunpou) {
        if (b && b.id) map.set(b.id, b);
      }
      for (const exCard of expandBunpouItemsToExampleCards(snap.bunpou)) {
        if (exCard && exCard.id) map.set(exCard.id, exCard);
      }
      for (const c of allCustom) {
        if (c && c.id) map.set(c.id, c);
      }
      if (map.size > 0) {
        cachedAllCardsMap = map;
        return map;
      }
    }
  } catch (e) {}

  // 2. Try fast path: read from appDb if already populated
  try {
    const count = await appDb.chapters.count();
    if (count > 0) {
      const allEntries = await appDb.chapters.toArray();
      for (const entry of allEntries) {
        if (Array.isArray(entry.data)) {
          for (const item of entry.data) {
            if (item && item.id) map.set(item.id, item);
          }
        }
      }
      if (map.size > 0) {
        cachedAllCardsMap = map;
        return map;
      }
    }
  } catch (e) {}

  // 3. Try fetching /all-data.json directly (single fast bundle)
  try {
    const res = await fetch('/all-data.json');
    if (res.ok) {
      const allData = await res.json();
      for (const [, chapterData] of Object.entries(allData)) {
        const items = Array.isArray(chapterData) ? chapterData : (chapterData as any)?.default;
        if (Array.isArray(items)) {
          for (const item of items) {
            if (item && item.id) map.set(item.id, item);
          }
        }
      }
      if (map.size > 0) {
        cachedAllCardsMap = map;
        return map;
      }
    }
  } catch (e) {}

  cachedAllCardsMap = map;
  return map;
}

export interface UniversalKotobaItem extends KotobaItem {
  sourceId: string;
  sourceTitle: string;
  sourceCategory: "minna" | "irodori" | "n3";
  chapterId: string;
  chapterLabel: string;
}

export async function fetchAllKotobaForSearch(): Promise<UniversalKotobaItem[]> {
  if (cachedAllKotobaList && cachedAllKotobaList.length > 0) {
    return cachedAllKotobaList;
  }

  try {
    const snap = await warmDataCacheFromDexie();
    if (snap && snap.kotoba.length > 0) {
      const enriched: UniversalKotobaItem[] = snap.kotoba.map(it => {
        const cat = (it.source || "").startsWith("irodori") ? "irodori" : ((it.source as any) || "minna");
        const title = it.source === "minna" ? "Minna no Nihongo" : (it.source || "").startsWith("irodori") ? "Irodori" : "Sou N3";
        return {
          ...it,
          sourceId: it.source || "minna",
          sourceTitle: title,
          sourceCategory: cat,
          chapterId: `${it.source}_${(it.chapter || "").replace(/[^0-9]/g, "")}`,
          chapterLabel: it.chapter || "Bab"
        };
      });
      if (enriched.length > 0) {
        cachedAllKotobaList = enriched;
        return enriched;
      }
    }
  } catch (e) {}

  return [];
}

