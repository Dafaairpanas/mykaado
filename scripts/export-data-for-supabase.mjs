import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

console.log("=== EXPORT DATA FOR SUPABASE & NATIVE CUSTOM DECKS ===");

// 1. EXTRACT KOTOBA (Ringkas 9 fields)
const kotobaList = [];
const seenKotobaIds = new Set();

function cleanKotobaItem(item, sourceName, chapterName) {
  let id = item.id;
  // Pastikan ID unik
  if (seenKotobaIds.has(id)) {
    id = `${sourceName}_${chapterName}_${item.id}`.replace(/\s+/g, "_").toLowerCase();
  }
  seenKotobaIds.add(id);

  return {
    id: String(id),
    kanji: String(item.kanji || item.kana || "").trim(),
    kana: String(item.kana || item.kanji || "").trim(),
    romaji: String(item.romaji || "").trim(),
    meaning: String(item.meaning || "").trim(),
    level: String(item.level || "-").trim(),
    priority: typeof item.priority === "number" ? item.priority : 1,
    source: sourceName,
    chapter: String(item.chapter || chapterName || "Bab 01").trim()
  };
}

// 1a. Minna
const minnaDir = path.join(rootDir, "src/data/kotoba/minna-migrated");
if (fs.existsSync(minnaDir)) {
  const files = fs.readdirSync(minnaDir).filter(f => f.endsWith(".json"));
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(minnaDir, file), "utf-8"));
    const items = Array.isArray(raw) ? raw : (raw.items || []);
    const chapterName = file.replace(".json", "").replace("bab-", "Bab ");
    for (const item of items) {
      kotobaList.push(cleanKotobaItem(item, "minna", chapterName));
    }
  }
}

// 1b. Irodori A1, A2-1, A2-2
const irodoriConfigs = [
  { sub: "a1", source: "irodori_a1" },
  { sub: "a2-1", source: "irodori_a2_1" },
  { sub: "a2-2", source: "irodori_a2_2" }
];
for (const conf of irodoriConfigs) {
  const dir = path.join(rootDir, "src/data/kotoba/irodori-migrated", conf.sub);
  if (fs.existsSync(dir)) {
    const files = fs.readdirSync(dir).filter(f => f.endsWith(".json"));
    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, file), "utf-8"));
      const items = Array.isArray(raw) ? raw : (raw.items || []);
      const chapterName = file.replace(".json", "").replace("bab-", "Bab ");
      for (const item of items) {
        kotobaList.push(cleanKotobaItem(item, conf.source, chapterName));
      }
    }
  }
}

// 1c. Sou N3
const n3Dir = path.join(rootDir, "src/data/kotoba/n3-migrated");
if (fs.existsSync(n3Dir)) {
  const files = fs.readdirSync(n3Dir).filter(f => f.endsWith(".json"));
  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(n3Dir, file), "utf-8"));
    const items = Array.isArray(raw) ? raw : (raw.items || []);
    const chapterName = file.replace(".json", "").replace("bab-", "Bab ");
    for (const item of items) {
      kotobaList.push(cleanKotobaItem(item, "n3", chapterName));
    }
  }
}

console.log(`✓ Total Kotoba diekstrak: ${kotobaList.length} items (Unique IDs: ${seenKotobaIds.size})`);

// 2. EXTRACT PURE KANJI (6 fields)
const pureKanjiFiles = [
  "n5.json", "n4.json", "n3.json", "n2.json", "n1.json",
  "irodorikanjidasar.json", "iroa1.json", "iroa2-1.json", "iroa2_2.json",
  "kanjirodori.json", "marugoto.json"
];

const kanjiList = [];
const seenKanjiIds = new Set();

for (const file of pureKanjiFiles) {
  const filePath = path.join(rootDir, "src/data/kanji", file);
  if (!fs.existsSync(filePath)) continue;

  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const items = Array.isArray(raw) ? raw : (raw.items || []);
  const filePrefix = file.replace(".json", "").replace(/[^a-zA-Z0-9]/g, "_");

  for (const item of items) {
    let id = item.id ? String(item.id) : `kj_${filePrefix}_${kanjiList.length + 1}`;
    if (seenKanjiIds.has(id)) {
      id = `${filePrefix}_${id}`;
    }
    seenKanjiIds.add(id);

    kanjiList.push({
      id,
      kanji: String(item.kanji || "").trim(),
      onyomi: String(item.onyomi || "").trim(),
      kunyomi: String(item.kunyomi || "").trim(),
      meaning: String(item.meaning || "").trim(),
      level: String(item.level || "-").trim()
    });
  }
}

console.log(`✓ Total Murni Kanji diekstrak: ${kanjiList.length} items (Unique IDs: ${seenKanjiIds.size})`);

// 3. EXTRACT BUNPOU (Ringkas 10 fields)
const ringkasanFile = path.join(rootDir, "src/data/ringkasan/data.json");
const bunpouList = [];
const seenBunpouIds = new Set();

if (fs.existsSync(ringkasanFile)) {
  const raw = JSON.parse(fs.readFileSync(ringkasanFile, "utf-8"));
  const sources = raw.sources || {};

  for (const [sourceKey, sourceObj] of Object.entries(sources)) {
    const items = sourceObj.items || [];
    for (const item of items) {
      let id = item.id ? String(item.id) : `bp_${sourceKey}_${bunpouList.length + 1}`;
      if (seenBunpouIds.has(id)) {
        id = `${sourceKey}_${id}`;
      }
      seenBunpouIds.add(id);

      bunpouList.push({
        id,
        source: sourceKey,
        chapter: String(item.chapter || "Bab 01").trim(),
        level: String(item.level || "-").trim(),
        title: String(item.pattern || item.title || "").trim(),
        meaning: String(item.meaning || "").trim(),
        formula: String(item.connection || item.formula || "").trim(),
        explanation: String(item.explanation || "").trim(),
        examples: Array.isArray(item.examples) && item.examples.length > 0 
          ? item.examples 
          : (item.example ? [{ jp: item.example, id: item.example_id || "" }] : []),
        tags: Array.isArray(item.tags) ? item.tags : []
      });
    }
  }
}

console.log(`✓ Total Bunpou diekstrak: ${bunpouList.length} items (Unique IDs: ${seenBunpouIds.size})`);

// 4. EXTRACT EXTRA FILES KE NATIVE CUSTOM DECKS
// File: sswpm.json, kanjiforjft_1.json, kotobalatsol1.json, kotoba_a1_ekstra.json
const nativeCustomDecks = [];

const extraConfigs = [
  { file: "sswpm.json", name: "SSW Pengolahan Makanan", desc: "Kosakata industri pengolahan makanan SSW PM", color: "#10b981" },
  { file: "kanjiforjft_1.json", name: "Kanji for JFT Basic", desc: "Daftar kanji & kosakata penunjang ujian JFT Basic A2", color: "#6366f1" },
  { file: "kotobalatsol1.json", name: "Kotoba Latihan Soal 1", desc: "Kosakata penting latihan soal JFT/JLPT", color: "#f59e0b" },
  { file: "kotoba_a1_ekstra.json", name: "Kotoba Irodori A1 Ekstra", desc: "Kosakata tambahan Irodori level A1", color: "#ec4899" }
];

for (const conf of extraConfigs) {
  const filePath = path.join(rootDir, "src/data/kanji", conf.file);
  if (!fs.existsSync(filePath)) continue;

  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const items = Array.isArray(raw) ? raw : (raw.items || []);
  const deckId = `deck-native-${conf.file.replace(".json", "").replace(/[^a-zA-Z0-9]/g, "-")}`;

  const cards = items.map((item, idx) => ({
    id: `card-${deckId}-${idx + 1}`,
    deck_id: deckId,
    kanji: String(item.kanji || item.kana || "").trim(),
    kana: String(item.kana || item.kanji || "").trim(),
    romaji: String(item.romaji || "").trim(),
    meaning: String(item.meaning || "").trim(),
    notes: item.chapter ? `Bab: ${item.chapter}` : (item.level ? `Level: ${item.level}` : ""),
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  }));

  nativeCustomDecks.push({
    id: deckId,
    name: conf.name,
    description: conf.desc,
    color: conf.color,
    parent_id: null,
    cards_count: cards.length,
    cards: cards
  });
}

console.log(`✓ Total Native Custom Decks: ${nativeCustomDecks.length} decks (${nativeCustomDecks.reduce((a, b) => a + b.cards_count, 0)} kartu)`);

// 5. OUTPUT KE FOLDER supabase/seed/ & src/data/
const outDir = path.join(rootDir, "supabase/seed");
if (!fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

fs.writeFileSync(path.join(outDir, "kotoba.json"), JSON.stringify(kotobaList, null, 2));
fs.writeFileSync(path.join(outDir, "kanji.json"), JSON.stringify(kanjiList, null, 2));
fs.writeFileSync(path.join(outDir, "bunpou.json"), JSON.stringify(bunpouList, null, 2));
fs.writeFileSync(path.join(rootDir, "src/data/custom-native-decks.json"), JSON.stringify(nativeCustomDecks, null, 2));

console.log("\n✅ Sukses! File output tersimpan di:");
console.log("- supabase/seed/kotoba.json");
console.log("- supabase/seed/kanji.json");
console.log("- supabase/seed/bunpou.json");
console.log("- src/data/custom-native-decks.json");

