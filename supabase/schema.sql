-- ====================================================================
-- MYKAADO SUPABASE DATABASE SCHEMA
-- Ringkas, Cepat, Offline-Ready
-- ====================================================================

-- 1. TABEL KOTOBA (Semua Kosakata: Minna, Irodori, Sou N3)
-- Schema ringkas: hanya field esensial + source & chapter untuk filter
CREATE TABLE IF NOT EXISTS public.kotoba (
  id TEXT PRIMARY KEY,                       -- contoh: "mn-01-001", "ir-a1-01-001"
  kanji TEXT NOT NULL,                       -- Kanji/kata asli: "学校"
  kana TEXT NOT NULL,                        -- Hiragana/Katakana: "がっこう"
  romaji TEXT NOT NULL,                      -- Romaji: "gakkou"
  meaning TEXT NOT NULL,                     -- Arti Indonesia: "sekolah"
  level TEXT NOT NULL,                       -- Level: "N5", "N4", "N3", "A1", "A2", "-"
  priority INTEGER NOT NULL DEFAULT 1,       -- 1 = Wajib, 2 = Reff, 3 = Trash
  source TEXT NOT NULL,                      -- "minna", "irodori_a1", "irodori_a2_1", "irodori_a2_2", "n3"
  chapter TEXT NOT NULL                      -- "Bab 01", "Bab 02", dst.
);

-- Index untuk filter cepat
CREATE INDEX IF NOT EXISTS idx_kotoba_source ON public.kotoba(source);
CREATE INDEX IF NOT EXISTS idx_kotoba_source_chapter ON public.kotoba(source, chapter);
CREATE INDEX IF NOT EXISTS idx_kotoba_priority ON public.kotoba(priority);
CREATE INDEX IF NOT EXISTS idx_kotoba_level ON public.kotoba(level);

-- 2. TABEL KANJI (Hanya Kanji Tunggal Murni)
-- Dihapus field yang tidak perlu, murni kanji karakter
CREATE TABLE IF NOT EXISTS public.kanji (
  id TEXT PRIMARY KEY,                       -- contoh: "kj-n5-001"
  kanji TEXT NOT NULL,                       -- Karakter: "一", "安"
  onyomi TEXT NOT NULL DEFAULT '',           -- "イチ、イツ"
  kunyomi TEXT NOT NULL DEFAULT '',          -- "ひと.つ"
  meaning TEXT NOT NULL,                     -- "satu"
  level TEXT NOT NULL                        -- "N5", "N4", "N3", "N2", "N1"
);

CREATE INDEX IF NOT EXISTS idx_kanji_level ON public.kanji(level);

-- 3. TABEL BUNPOU (Pola Tata Bahasa Ringkasan)
CREATE TABLE IF NOT EXISTS public.bunpou (
  id TEXT PRIMARY KEY,                       -- contoh: "minna_bab01_1"
  source TEXT NOT NULL,                      -- "minna", "irodori", "n3"
  chapter TEXT NOT NULL,                     -- "Bab 01"
  level TEXT NOT NULL DEFAULT '',            -- "N5", "A1", "N3"
  title TEXT NOT NULL,                       -- "～は～です"
  meaning TEXT NOT NULL,                     -- Arti / fungsi pola
  formula TEXT DEFAULT '',                   -- Rumus: "{A} は {B} です"
  explanation TEXT DEFAULT '',               -- Penjelasan detail
  examples JSONB DEFAULT '[]'::jsonb,        -- Array contoh: [{"jp": "...", "id": "..."}]
  tags TEXT[] DEFAULT '{}'::text[]           -- Array tags: ["N5", "Perkenalan"]
);

CREATE INDEX IF NOT EXISTS idx_bunpou_source ON public.bunpou(source);
CREATE INDEX IF NOT EXISTS idx_bunpou_source_chapter ON public.bunpou(source, chapter);

-- 4. TABEL VERSION TRACKING (Untuk Sinkronisasi Client ke IndexedDB)
CREATE TABLE IF NOT EXISTS public.data_version (
  table_name TEXT PRIMARY KEY,               -- "kotoba", "kanji", "bunpou"
  version INTEGER NOT NULL DEFAULT 1,        -- Versi angka, naik jika ada data diupdate
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Seed initial data_version
INSERT INTO public.data_version (table_name, version) VALUES
  ('kotoba', 1),
  ('kanji', 1),
  ('bunpou', 1)
ON CONFLICT (table_name) DO NOTHING;

-- ====================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- Materi konten bersifat PUBLIC READ (siapapun bisa baca via anon key)
-- Serta allow INSERT & UPDATE agar script seed dapat mengunggah data
-- ====================================================================

ALTER TABLE public.kotoba ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kanji ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bunpou ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_version ENABLE ROW LEVEL SECURITY;

-- 1. KOTOBA POLICIES
DROP POLICY IF EXISTS "Public read kotoba" ON public.kotoba;
CREATE POLICY "Public read kotoba" ON public.kotoba FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow seed insert kotoba" ON public.kotoba;
CREATE POLICY "Allow seed insert kotoba" ON public.kotoba FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow seed update kotoba" ON public.kotoba;
CREATE POLICY "Allow seed update kotoba" ON public.kotoba FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Allow delete kotoba" ON public.kotoba;
CREATE POLICY "Allow delete kotoba" ON public.kotoba FOR DELETE USING (true);

-- 2. KANJI POLICIES
DROP POLICY IF EXISTS "Public read kanji" ON public.kanji;
CREATE POLICY "Public read kanji" ON public.kanji FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow seed insert kanji" ON public.kanji;
CREATE POLICY "Allow seed insert kanji" ON public.kanji FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow seed update kanji" ON public.kanji;
CREATE POLICY "Allow seed update kanji" ON public.kanji FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Allow delete kanji" ON public.kanji;
CREATE POLICY "Allow delete kanji" ON public.kanji FOR DELETE USING (true);

-- 3. BUNPOU POLICIES
DROP POLICY IF EXISTS "Public read bunpou" ON public.bunpou;
CREATE POLICY "Public read bunpou" ON public.bunpou FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow seed insert bunpou" ON public.bunpou;
CREATE POLICY "Allow seed insert bunpou" ON public.bunpou FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow seed update bunpou" ON public.bunpou;
CREATE POLICY "Allow seed update bunpou" ON public.bunpou FOR UPDATE USING (true);

DROP POLICY IF EXISTS "Allow delete bunpou" ON public.bunpou;
CREATE POLICY "Allow delete bunpou" ON public.bunpou FOR DELETE USING (true);

-- 4. DATA_VERSION POLICIES
DROP POLICY IF EXISTS "Public read data_version" ON public.data_version;
CREATE POLICY "Public read data_version" ON public.data_version FOR SELECT USING (true);

DROP POLICY IF EXISTS "Allow seed insert data_version" ON public.data_version;
CREATE POLICY "Allow seed insert data_version" ON public.data_version FOR INSERT WITH CHECK (true);

DROP POLICY IF EXISTS "Allow seed update data_version" ON public.data_version;
CREATE POLICY "Allow seed update data_version" ON public.data_version FOR UPDATE USING (true);

