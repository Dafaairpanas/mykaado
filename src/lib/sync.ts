import { db } from "./db";
import { supabase } from "./supabase";
import type { KotobaItem, KanjiItem, BunpouItem, CustomDeck, CustomCard } from "@/types";
import nativeDecksData from "@/data/custom-native-decks.json";

class SyncManager {
  private syncAllPromise: Promise<void> | null = null;
  private syncBunpouPromise: Promise<void> | null = null;

  /**
   * Cek apakah Supabase sudah dikonfigurasi dengan URL & Key asli
   */
  isSupabaseConfigured(): boolean {
    const url = import.meta.env.VITE_SUPABASE_URL;
    return !!url && !url.includes("placeholder");
  }

  /**
   * Inisialisasi data lokal di IndexedDB:
   * 1. Cek apakah Native Custom Decks (SSW PM, Kanji for JFT, dll.) sudah ada, jika belum masukkan.
   * 2. Cek apakah tabel kotoba sudah memiliki data di IndexedDB.
   *    - Jika kosong & Supabase online: unduh dari Supabase.
   *    - Jika kosong & Supabase belum diset/offline: fallback lokal.
   * 3. Jika sudah ada data, lakukan background check versi ke Supabase.
   */
  async init(): Promise<void> {
    try {
      // 1. Pastikan Native Custom Decks tersedia
      await this.seedNativeCustomDecks();

      // 2. Cek cache konten IndexedDB
      const kotobaCount = await db.kotoba.count();
      if (kotobaCount === 0) {
        console.log("[SyncManager] IndexedDB kosong. Memulai inisialisasi konten...");
        if (this.isSupabaseConfigured() && navigator.onLine) {
          await this.pullAllFromSupabase();
        }
      } else {
        // Konten sudah ada, cek update di background jika online
        if (this.isSupabaseConfigured() && navigator.onLine) {
          this.checkRemoteVersion().catch(console.error);
        }
      }
    } catch (err) {
      console.warn("[SyncManager] Inisialisasi sync gagal atau offline:", err);
    }
  }

  /**
   * Daftarkan Native Custom Decks (SSW PM, Kanji for JFT, Kotoba Latsol 1, Kotoba A1 Ekstra)
   * ke dalam IndexedDB agar langsung dapat dipelajari di menu CUSTOM.
   */
  async seedNativeCustomDecks(): Promise<void> {
    const existingDecks = await db.custom_decks.toArray();
    const existingIds = new Set(existingDecks.map(d => d.id));

    const decksToInsert: CustomDeck[] = [];
    const cardsToInsert: CustomCard[] = [];

    for (const deck of (nativeDecksData as any[])) {
      if (!existingIds.has(deck.id)) {
        const now = new Date();
        decksToInsert.push({
          id: deck.id,
          name: deck.name,
          description: deck.description,
          color: deck.color,
          parent_id: null,
          created_at: now,
          updated_at: now
        });

        for (const card of deck.cards || []) {
          cardsToInsert.push({
            id: card.id,
            deck_id: card.deck_id,
            kanji: card.kanji,
            kana: card.kana,
            romaji: card.romaji,
            meaning: card.meaning,
            notes: card.notes,
            created_at: now,
            updated_at: now
          });
        }
      }
    }

    if (decksToInsert.length > 0) {
      await db.custom_decks.bulkPut(decksToInsert);
      await db.custom_cards.bulkPut(cardsToInsert);
      console.log(`[SyncManager] Berhasil mendaftarkan ${decksToInsert.length} Native Custom Decks (${cardsToInsert.length} kartu).`);
    }
  }

  /**
   * Helper untuk fetch data dari Supabase dengan pagination agar tidak terpotong batas max_rows (1000)
   */
  private async fetchAllPaginated<T>(tableName: string, pageSize = 1000): Promise<T[]> {
    const allRecords: T[] = [];
    let from = 0;

    while (true) {
      const { data, error } = await supabase
        .from(tableName)
        .select("*")
        .range(from, from + pageSize - 1);

      if (error) {
        console.error(`[SyncManager] Error saat fetch ${tableName} range ${from}-${from + pageSize - 1}:`, error.message);
        break;
      }

      if (!data || data.length === 0) break;
      allRecords.push(...(data as T[]));

      if (data.length < pageSize) break;
      from += pageSize;
    }

    return allRecords;
  }

  /**
   * Tarik khusus data Bunpou dari Supabase ke IndexedDB secara cepat
   */
  async pullBunpou(): Promise<void> {
    if (this.syncBunpouPromise) return this.syncBunpouPromise;
    this.syncBunpouPromise = (async () => {
      try {
        console.log("[SyncManager] Mengunduh data bunpou dari Supabase...");
        const bunpouData = await this.fetchAllPaginated<BunpouItem>("bunpou");
        if (bunpouData.length > 0) {
          await db.bunpou.clear();
          await db.bunpou.bulkPut(bunpouData);
          await db.sync_meta.put({ key: "bunpou", version: 1, updated_at: Date.now() });
          console.log(`[SyncManager] Disimpan ke IndexedDB: ${bunpouData.length} bunpou`);
        }
      } catch (e) {
        console.error("[SyncManager] Gagal pull bunpou dari Supabase:", e);
      } finally {
        this.syncBunpouPromise = null;
      }
    })();
    return this.syncBunpouPromise;
  }

  /**
   * Tarik seluruh data (Kotoba, Kanji, Bunpou) secara paralel dari Supabase ke IndexedDB
   */
  async pullAllFromSupabase(): Promise<void> {
    if (this.syncAllPromise) return this.syncAllPromise;

    this.syncAllPromise = (async () => {
      try {
        console.log("[SyncManager] Memulai sinkronisasi data paralel dari Supabase...");
        await Promise.all([
          (async () => {
            const kotobaData = await this.fetchAllPaginated<KotobaItem>("kotoba");
            if (kotobaData.length > 0) {
              await db.kotoba.clear();
              await db.kotoba.bulkPut(kotobaData);
              await db.sync_meta.put({ key: "kotoba", version: 1, updated_at: Date.now() });
              console.log(`[SyncManager] Disimpan ke IndexedDB: ${kotobaData.length} kotoba`);
            }
          })(),
          (async () => {
            const kanjiData = await this.fetchAllPaginated<KanjiItem>("kanji");
            if (kanjiData.length > 0) {
              await db.kanji.clear();
              await db.kanji.bulkPut(kanjiData);
              await db.sync_meta.put({ key: "kanji", version: 1, updated_at: Date.now() });
              console.log(`[SyncManager] Disimpan ke IndexedDB: ${kanjiData.length} kanji`);
            }
          })(),
          (async () => {
            const bunpouData = await this.fetchAllPaginated<BunpouItem>("bunpou");
            if (bunpouData.length > 0) {
              await db.bunpou.clear();
              await db.bunpou.bulkPut(bunpouData);
              await db.sync_meta.put({ key: "bunpou", version: 1, updated_at: Date.now() });
              console.log(`[SyncManager] Disimpan ke IndexedDB: ${bunpouData.length} bunpou`);
            }
          })()
        ]);

        console.log("[SyncManager] Sinkronisasi awal dari Supabase ke IndexedDB berhasil!");
      } catch (e) {
        console.error("[SyncManager] Gagal pull data dari Supabase:", e);
      } finally {
        this.syncAllPromise = null;
      }
    })();

    return this.syncAllPromise;
  }

  /**
   * Cek versi tabel data di Supabase untuk menentukan apakah perlu sinkronisasi ulang
   */
  async checkRemoteVersion(): Promise<void> {
    try {
      const { data, error } = await supabase.from("data_version").select("*");
      if (error || !data) return;

      for (const row of data) {
        const localMeta = await db.sync_meta.get(row.table_name);
        if (!localMeta || localMeta.version < row.version) {
          console.log(`[SyncManager] Versi baru ditemukan untuk ${row.table_name} (v${row.version}). Memperbarui...`);
          const freshData = await this.fetchAllPaginated<any>(row.table_name);
          if (freshData && freshData.length > 0) {
            if (row.table_name === "kotoba") {
              await db.transaction("rw", db.kotoba, async () => {
                await db.kotoba.clear();
                await db.kotoba.bulkPut(freshData);
              });
            }
            if (row.table_name === "kanji") {
              await db.transaction("rw", db.kanji, async () => {
                await db.kanji.clear();
                await db.kanji.bulkPut(freshData);
              });
            }
            if (row.table_name === "bunpou") {
              await db.transaction("rw", db.bunpou, async () => {
                await db.bunpou.clear();
                await db.bunpou.bulkPut(freshData);
              });
            }
            await db.sync_meta.put({
              key: row.table_name,
              version: row.version,
              updated_at: Date.now()
            });
            console.log(`[SyncManager] Tabel ${row.table_name} berhasil diperbarui ke v${row.version}`);
          }
        }
      }
    } catch (err) {
      console.warn("[SyncManager] Gagal cek versi remote:", err);
    }
  }
}

export const syncManager = new SyncManager();

