-- ====================================================================
-- MYKAADO: FILTER BUKAN BUNPOU & BERSIHKAN DUPLIKAT (MINNA & IRODORI)
-- Total dihapus: 59 baris (13 Minna + 9 Irodori Non-Bunpou + 37 Duplikat A2.1 Bab 01-09)
-- Serta normalisasi chapter Irodori A2.1 (1..18 -> Bab 01..Bab 18)
-- ====================================================================

BEGIN;

-- 1. Hapus item bukan bunpou & duplikat lama A2.1
DELETE FROM public.bunpou
WHERE id IN (
  'minna_minna_bab01_m_bab01_6_6',
  'minna_minna_bab02_m_bab02_3_3',
  'minna_minna_bab02_m_bab02_7_7',
  'minna_minna_bab02_m_bab02_8_8',
  'minna_minna_bab05_m_bab05_7_7',
  'minna_minna_bab06_m_bab06_4_4',
  'minna_minna_bab06_m_bab06_8_8',
  'minna_minna_bab07_m_bab07_6_6',
  'minna_minna_bab10_m_bab10_6_6',
  'minna_minna_bab11_m_bab11_2_2',
  'minna_minna_bab14_m_bab14_1_1',
  'minna_minna_bab20_m_bab20_4_4',
  'minna_minna_bab20_m_bab20_5_5',
  'irodori_a1_bab01_i_bab01_1_1',
  'irodori_a1_bab01_i_bab01_3_3',
  'irodori_a1_bab02_i_bab02_1_1',
  'irodori_a1_bab10_i_a1_bab10_2_2',
  'irodori_a2.1_bab01_i_bab01_1_1',
  'irodori_a2.1_bab01_i_bab01_2_2',
  'irodori_a2.1_bab01_i_bab01_3_3',
  'irodori_a2.1_bab01_i_bab01_4_4',
  'irodori_a2.1_bab02_i_bab02_1_1',
  'irodori_a2.1_bab02_i_bab02_2_2',
  'irodori_a2.1_bab02_i_bab02_3_3',
  'irodori_a2.1_bab02_i_bab02_4_4',
  'irodori_a2.1_bab02_i_bab02_5_5',
  'irodori_a2.1_bab02_i_bab02_6_6',
  'irodori_a2.1_bab03_i_bab03_1_1',
  'irodori_a2.1_bab03_i_bab03_2_2',
  'irodori_a2.1_bab03_i_bab03_3_3',
  'irodori_a2.1_bab04_i_bab04_1_1',
  'irodori_a2.1_bab04_i_bab04_2_2',
  'irodori_a2.1_bab04_i_bab04_3_3',
  'irodori_a2.1_bab04_i_bab04_4_4',
  'irodori_a2.1_bab05_i_bab05_1_1',
  'irodori_a2.1_bab05_i_bab05_2_2',
  'irodori_a2.1_bab05_i_bab05_3_3',
  'irodori_a2.1_bab06_i_bab06_1_1',
  'irodori_a2.1_bab06_i_bab06_2_2',
  'irodori_a2.1_bab06_i_bab06_3_3',
  'irodori_a2.1_bab07_i_bab07_1_1',
  'irodori_a2.1_bab07_i_bab07_2_2',
  'irodori_a2.1_bab07_i_bab07_3_3',
  'irodori_a2.1_bab07_i_bab07_4_4',
  'irodori_a2.1_bab08_i_bab08_1_1',
  'irodori_a2.1_bab08_i_bab08_2_2',
  'irodori_a2.1_bab08_i_bab08_3_3',
  'irodori_a2.1_bab08_i_bab08_4_4',
  'irodori_a2.1_bab08_i_bab08_5_5',
  'irodori_a2.1_bab09_i_bab09_1_1',
  'irodori_a2.1_bab09_i_bab09_2_2',
  'irodori_a2.1_bab09_i_bab09_3_3',
  'irodori_a2.1_bab09_i_bab09_4_4',
  'irodori_a2.1_bab09_i_bab09_5_5',
  'irodori_a2.1_bab1_irodori_a2.1_bab1_1_1',
  'irodori_a2.1_bab12_irodori_a2.1_bab12_5_5',
  'irodori_a2.1_bab13_irodori_a2.1_bab13_5_5',
  'irodori_a2.1_bab4_irodori_a2.1_bab4_2_2',
  'irodori_a2.2_bab01_i_bab01_4_4'
);

-- 2. Normalisasi nama chapter Irodori A2.1 resmi (1..18 -> Bab 01..Bab 18)
UPDATE public.bunpou
SET chapter = 'Bab ' || LPAD(chapter, 2, '0')
WHERE source = 'irodori'
  AND level = 'A2.1'
  AND chapter ~ '^[0-9]+$';

-- 3. Naikkan versi bunpou agar seluruh browser / PWA otomatis sinkron ke IndexedDB
UPDATE public.data_version
SET version = version + 1, updated_at = now()
WHERE table_name = 'bunpou';

COMMIT;
