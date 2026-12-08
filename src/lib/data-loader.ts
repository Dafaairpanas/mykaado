import { appDb } from "./indexeddb";
import { db } from "./db";
import type { KotobaItem } from "@/types";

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

// Helper to fetch cards for selected decks
export async function fetchSelectedDecks(selectedChapterIds: string[]) {
  // Fast path: Query directly from Dexie IndexedDB (cache dari Supabase) jika sudah populated!
  try {
    const kotobaCount = await db.kotoba.count();
    const kanjiCount = await db.kanji.count();
    const bunpouCount = await db.bunpou.count();

    if (kotobaCount > 0 || kanjiCount > 0 || bunpouCount > 0) {
      const results: any[] = [];
      const unhandledChapterIds: string[] = [];

      for (const chId of selectedChapterIds) {
        // Kotoba checks
        if (chId.startsWith("ir_a1_")) {
          const ch = "Bab " + chId.replace("ir_a1_", "");
          const items = await db.kotoba.where("source").equals("irodori_a1").and(k => k.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("ir_a2_1_")) {
          const ch = "Bab " + chId.replace("ir_a2_1_", "");
          const items = await db.kotoba.where("source").equals("irodori_a2_1").and(k => k.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("ir_a2_2_")) {
          const ch = "Bab " + chId.replace("ir_a2_2_", "");
          const items = await db.kotoba.where("source").equals("irodori_a2_2").and(k => k.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("minna_")) {
          const ch = "Bab " + chId.replace("minna_", "");
          const items = await db.kotoba.where("source").equals("minna").and(k => k.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("n3_")) {
          const ch = "Bab " + chId.replace("n3_", "");
          const items = await db.kotoba.where("source").equals("n3").and(k => k.chapter === ch).toArray();
          results.push(...items);
        }
        // Bunpou checks
        else if (chId.startsWith("bp_minna_")) {
          const ch = "Bab " + chId.replace("bp_minna_", "");
          const items = await db.bunpou.where("source").equals("minna").and(b => b.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("bp_n3_")) {
          const ch = "Bab " + chId.replace("bp_n3_", "");
          const items = await db.bunpou.where("source").equals("n3").and(b => b.chapter === ch).toArray();
          results.push(...items);
        } else if (chId.startsWith("bp_irodori_a1_")) {
          const ch = "Bab " + chId.replace("bp_irodori_a1_", "");
          const items = await db.bunpou.where("source").equals("irodori").and(b => b.chapter === ch && b.level === "A1").toArray();
          results.push(...items);
        } else if (chId.startsWith("bp_irodori_a2_1_")) {
          const ch = "Bab " + chId.replace("bp_irodori_a2_1_", "");
          const items = await db.bunpou.where("source").equals("irodori").and(b => b.chapter === ch && b.level.includes("A2.1")).toArray();
          results.push(...items);
        } else if (chId.startsWith("bp_irodori_a2_2_")) {
          const ch = "Bab " + chId.replace("bp_irodori_a2_2_", "");
          const items = await db.bunpou.where("source").equals("irodori").and(b => b.chapter === ch && b.level.includes("A2.2")).toArray();
          results.push(...items);
        } else if (chId.startsWith("bp_irodori_")) {
          const ch = "Bab " + chId.replace("bp_irodori_", "");
          const items = await db.bunpou.where("source").equals("irodori").and(b => b.chapter === ch).toArray();
          results.push(...items);
        }
        // Kanji checks
        else if (chId === "kj_n5") {
          const items = await db.kanji.where("level").equals("N5").and(k => !k.id.includes("irodori")).toArray();
          results.push(...items);
        } else if (chId === "kj_n4") {
          const items = await db.kanji.where("level").equals("N4").toArray();
          results.push(...items);
        } else if (chId === "kj_n3") {
          const items = await db.kanji.where("level").equals("N3").and(k => !k.id.includes("irodori")).toArray();
          results.push(...items);
        } else if (chId === "kj_n2") {
          const items = await db.kanji.where("level").equals("N2").and(k => !k.id.includes("irodori")).toArray();
          results.push(...items);
        } else if (chId === "kj_n1") {
          const items = await db.kanji.where("level").equals("N1").and(k => !k.id.includes("irodori")).toArray();
          results.push(...items);
        } else if (chId === "kj_irodori") {
          const items = await db.kanji.filter(k => k.id.startsWith("irodorikanjidasar")).toArray();
          results.push(...items);
        } else if (chId === "kj_iroa1") {
          const items = await db.kanji.filter(k => k.id.startsWith("kj-ir-a1")).toArray();
          results.push(...items);
        } else if (chId === "kj_iroa2_1") {
          const items = await db.kanji.filter(k => k.id.startsWith("kj-ir-a2-1")).toArray();
          results.push(...items);
        } else if (chId === "kj_iroa2_2") {
          const items = await db.kanji.filter(k => k.id.startsWith("kj-ir-a2-2")).toArray();
          results.push(...items);
        } else if (chId === "kj_kanjirodori") {
          const items = await db.kanji.filter(k => k.id.startsWith("ir-a2-1-99")).toArray();
          results.push(...items);
        } else if (chId === "kj_marugoto") {
          const items = await db.kanji.filter(k => k.id.startsWith("kj-mg")).toArray();
          results.push(...items);
        } else {
          unhandledChapterIds.push(chId);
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

let cachedAllCardsMap: Map<string, any> | null = null;

// Helper to fetch all cards as a map (useful for history lookups)
export async function fetchAllCardsMap(): Promise<Map<string, any>> {
  if (cachedAllCardsMap && cachedAllCardsMap.size > 0) {
    return cachedAllCardsMap;
  }

  const map = new Map<string, any>();

  // 1. Try reading directly from Dexie DB (db.kotoba, db.kanji, db.custom_cards)
  try {
    const kotobaCount = await db.kotoba.count();
    if (kotobaCount > 0) {
      const allKotoba = await db.kotoba.toArray();
      for (const k of allKotoba) {
        if (k && k.id) map.set(k.id, k);
      }
      const allKanji = await db.kanji.toArray();
      for (const kj of allKanji) {
        if (kj && kj.id) map.set(kj.id, kj);
      }
      const allCustom = await db.custom_cards.toArray();
      for (const c of allCustom) {
        if (c && c.id) map.set(c.id, c);
      }
      const allBunpou = await db.bunpou.toArray();
      for (const b of allBunpou) {
        if (b && b.id) map.set(b.id, b);
      }
      for (const exCard of expandBunpouItemsToExampleCards(allBunpou)) {
        if (exCard && exCard.id) map.set(exCard.id, exCard);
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

let cachedAllKotobaList: UniversalKotobaItem[] | null = null;

export async function fetchAllKotobaForSearch(): Promise<UniversalKotobaItem[]> {
  if (cachedAllKotobaList && cachedAllKotobaList.length > 0) {
    return cachedAllKotobaList;
  }

  // 1. Try fast path: read directly from Dexie DB (db.kotoba)
  try {
    const count = await db.kotoba.count();
    if (count > 0) {
      const kotobaItems = await db.kotoba.toArray();
      const enriched: UniversalKotobaItem[] = kotobaItems.map(it => {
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

  const enriched: UniversalKotobaItem[] = [];

  cachedAllKotobaList = enriched;
  return enriched;
}

