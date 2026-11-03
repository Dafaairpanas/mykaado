import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { createClient } from "@supabase/supabase-js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");

// Baca .env jika ada
const envPath = path.join(rootDir, ".env");
let supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
let supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_KEY;

if (fs.existsSync(envPath)) {
  const envContent = fs.readFileSync(envPath, "utf-8");
  for (const line of envContent.split("\n")) {
    const match = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (match) {
      const key = match[1];
      let val = (match[2] || "").trim().replace(/(^['"]|['"]$)/g, "");
      if (key === "VITE_SUPABASE_URL" && !supabaseUrl) supabaseUrl = val;
      if ((key === "SUPABASE_SERVICE_ROLE_KEY" || key === "VITE_SUPABASE_ANON_KEY") && !supabaseKey) supabaseKey = val;
    }
  }
}

console.log("=== SEED DATA TO SUPABASE ===");

if (!supabaseUrl || !supabaseKey || supabaseUrl.includes("placeholder")) {
  console.log("❌ Supabase URL atau Key belum diset di .env!");
  console.log("Pastikan membuat file .env berisi:");
  console.log("VITE_SUPABASE_URL=https://xxxx.supabase.co");
  console.log("VITE_SUPABASE_ANON_KEY=eyJhbGciOi...");
  console.log("\nAnda juga dapat mengimpor file JSON langsung di dashboard Supabase Table Editor!");
  process.exit(0);
}

const supabase = createClient(supabaseUrl, supabaseKey);

async function batchInsert(tableName, items, batchSize = 500) {
  console.log(`\nMemulai seeding tabel '${tableName}' (${items.length} records)...`);
  for (let i = 0; i < items.length; i += batchSize) {
    const batch = items.slice(i, i + batchSize);
    const { error } = await supabase.from(tableName).upsert(batch, { onConflict: "id" });
    if (error) {
      console.error(`❌ Error insert ke ${tableName} (batch ${i} - ${i + batch.length}):`, error.message);
      return;
    }
    const percent = Math.min(100, Math.round(((i + batch.length) / items.length) * 100));
    process.stdout.write(`  [${percent}%] ${i + batch.length}/${items.length} records\r`);
  }
  console.log(`\n✅ Tabel '${tableName}' selesai (${items.length} records)!`);
}

async function run() {
  const seedDir = path.join(rootDir, "supabase/seed");

  // 1. Kotoba
  const kotobaFile = path.join(seedDir, "kotoba.json");
  if (fs.existsSync(kotobaFile)) {
    const items = JSON.parse(fs.readFileSync(kotobaFile, "utf-8"));
    await batchInsert("kotoba", items);
  }

  // 2. Kanji
  const kanjiFile = path.join(seedDir, "kanji.json");
  if (fs.existsSync(kanjiFile)) {
    const items = JSON.parse(fs.readFileSync(kanjiFile, "utf-8"));
    await batchInsert("kanji", items);
  }

  // 3. Bunpou
  const bunpouFile = path.join(seedDir, "bunpou.json");
  if (fs.existsSync(bunpouFile)) {
    const items = JSON.parse(fs.readFileSync(bunpouFile, "utf-8"));
    await batchInsert("bunpou", items);
  }

  console.log("\n🎉 Seluruh seeding ke Supabase selesai dengan sukses!");
}

run().catch(console.error);

