import { db } from "./db";
import { supabase } from "./supabase";
import { invalidateDataCache, warmDataCacheFromDexie } from "./data-loader";
import type { KotobaItem, KanjiItem, BunpouItem, CustomDeck, CustomCard } from "@/types";
import nativeDecksData from "@/data/custom-native-decks.json";

export type SyncTableName = "kotoba" | "kanji" | "bunpou";

export interface SyncEngineStatus {
  state: "idle" | "checking" | "syncing" | "ready" | "offline" | "error";
  message: string;
  lastSyncedAt: number | null;
  counts: {
    kotoba: number;
    kanji: number;
    bunpou: number;
  };
  updatedTables: SyncTableName[];
}

const SYNC_EVENT_NAME = "mykaado-data-updated";
const CHANNEL_NAME = "mykaado_sync_channel";
const AUTO_CHECK_COOLDOWN_MS = 60_000;

function computeNativeSignature(decks: any[]): string {
  let cardCount = 0;
  let checksum = 0;
  for (const d of decks) {
    const cards = Array.isArray(d.cards) ? d.cards : [];
    cardCount += cards.length;
    for (const c of cards) {
      const s = `${c.id}|${c.kanji}|${c.kana}|${c.meaning}`;
      for (let i = 0; i < s.length; i++) {
        checksum = (checksum * 31 + s.charCodeAt(i)) >>> 0;
      }
    }
  }
  return `${decks.length}:${cardCount}:${checksum.toString(16)}`;
}

class SyncManager {
  private initPromise: Promise<void> | null = null;
  private syncAllPromise: Promise<SyncTableName[]> | null = null;
  private syncBunpouPromise: Promise<void> | null = null;
  private checkPromise: Promise<SyncTableName[]> | null = null;
  private listenersAttached = false;
  private lastRemoteCheckAt = 0;
  private channel: BroadcastChannel | null = null;
  private subscribers = new Set<(status: SyncEngineStatus) => void>();

  private status: SyncEngineStatus = {
    state: "idle",
    message: "",
    lastSyncedAt: null,
    counts: { kotoba: 0, kanji: 0, bunpou: 0 },
    updatedTables: [],
  };

  isSupabaseConfigured(): boolean {
    const url = import.meta.env.VITE_SUPABASE_URL;
    return !!url && !url.includes("placeholder");
  }

  getStatus(): SyncEngineStatus {
    return this.status;
  }

  subscribe(listener: (status: SyncEngineStatus) => void): () => void {
    this.subscribers.add(listener);
    listener(this.status);
    return () => {
      this.subscribers.delete(listener);
    };
  }

  private setStatus(patch: Partial<SyncEngineStatus>): void {
    this.status = { ...this.status, ...patch };
    for (const fn of this.subscribers) {
      try {
        fn(this.status);
      } catch {
        // Ignore subscriber errors
      }
    }
  }

  private broadcastUpdate(tables: SyncTableName[]): void {
    invalidateDataCache();
    void warmDataCacheFromDexie();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(SYNC_EVENT_NAME, { detail: { tables } }));
    }
    if (this.channel) {
      try {
        this.channel.postMessage({ type: "data-updated", tables });
      } catch {
        // Ignore channel errors
      }
    }
  }

  private attachLifecycleListeners(): void {
    if (this.listenersAttached || typeof window === "undefined") return;
    this.listenersAttached = true;

    if ("BroadcastChannel" in window) {
      try {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event) => {
          if (event.data?.type === "data-updated") {
            invalidateDataCache();
            void warmDataCacheFromDexie();
            window.dispatchEvent(
              new CustomEvent(SYNC_EVENT_NAME, { detail: { tables: event.data.tables || [] } })
            );
          }
        };
      } catch {
        // Ignore
      }
    }

    window.addEventListener("online", () => {
      void this.checkRemoteChanges(false);
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        if (Date.now() - this.lastRemoteCheckAt > AUTO_CHECK_COOLDOWN_MS) {
          void this.checkRemoteChanges(false);
        }
      }
    });
  }

  async refreshLocalCounts(): Promise<{ kotoba: number; kanji: number; bunpou: number }> {
    const [kotoba, kanji, bunpou] = await Promise.all([
      db.kotoba.count(),
      db.kanji.count(),
      db.bunpou.count(),
    ]);
    const counts = { kotoba, kanji, bunpou };
    const metas = await db.sync_meta.bulkGet(["kotoba", "kanji", "bunpou"]);
    const latestMetaTs = metas.reduce((max, m) => (m && m.updated_at > max ? m.updated_at : max), 0);
    this.setStatus({
      counts,
      lastSyncedAt: latestMetaTs || this.status.lastSyncedAt,
    });
    return counts;
  }

  /**
   * Inisialisasi cepat:
   * 1. Pre-warm Dexie -> RAM snapshot secara paralel agar aplikasi langsung responsif (<20ms).
   * 2. Sinkronkan Native Custom Decks jika ada pembaruan di custom-native-decks.json.
   * 3. Jika Dexie kosong & online: tarik paralel seluruh data dari Supabase.
   *    Jika sudah ada data & online: cek versi + jumlah baris remote di background, bersihkan & ganti hanya tabel yang berubah.
   */
  async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      this.attachLifecycleListeners();

      try {
        const [, , counts] = await Promise.all([
          this.seedNativeCustomDecks(),
          warmDataCacheFromDexie(),
          this.refreshLocalCounts(),
        ]);

        const isEmpty = counts.kotoba === 0 || counts.kanji === 0 || counts.bunpou === 0;

        if (!this.isSupabaseConfigured() || !navigator.onLine) {
          this.setStatus({
            state: navigator.onLine ? "ready" : "offline",
            message: navigator.onLine ? "Siap (cache lokal)" : "Mode offline aktif",
          });
          return;
        }

        if (isEmpty) {
          await this.checkRemoteChanges(false);
        } else {
          this.setStatus({ state: "ready", message: "Cache offline siap" });
          void this.checkRemoteChanges(false);
        }
      } catch (err) {
        console.warn("[SyncManager] Inisialisasi sync gagal atau offline:", err);
        this.setStatus({ state: "offline", message: "Menggunakan cache lokal" });
      }
    })();

    return this.initPromise;
  }

  /**
   * Daftarkan & perbarui Native Custom Decks ke IndexedDB jika signature berubah.
   * Deck custom buatan user tetap aman tidak tersentuh.
   */
  async seedNativeCustomDecks(): Promise<void> {
    const decks = nativeDecksData as any[];
    const signature = computeNativeSignature(decks);
    const meta = await db.sync_meta.get("native_custom_decks");
    const nativeIds = decks.map((d) => d.id);
    const existingDecks = await db.custom_decks.bulkGet(nativeIds);
    const allPresent = existingDecks.every(Boolean);

    if (allPresent && meta?.signature === signature) {
      return;
    }

    const now = new Date();
    const decksToPut: CustomDeck[] = [];
    const cardsToPut: CustomCard[] = [];

    for (const deck of decks) {
      decksToPut.push({
        id: deck.id,
        name: deck.name,
        description: deck.description,
        color: deck.color,
        parent_id: null,
        created_at: now,
        updated_at: now,
      });

      for (const card of deck.cards || []) {
        cardsToPut.push({
          id: card.id,
          deck_id: card.deck_id,
          kanji: card.kanji,
          kana: card.kana,
          romaji: card.romaji,
          meaning: card.meaning,
          notes: card.notes,
          created_at: now,
          updated_at: now,
        });
      }
    }

    await db.transaction("rw", [db.custom_decks, db.custom_cards, db.sync_meta], async () => {
      await db.custom_cards.where("deck_id").anyOf(nativeIds).delete();
      await db.custom_decks.bulkPut(decksToPut);
      if (cardsToPut.length > 0) {
        await db.custom_cards.bulkPut(cardsToPut);
      }
      await db.sync_meta.put({
        key: "native_custom_decks",
        version: 1,
        signature,
        row_count: cardsToPut.length,
        updated_at: Date.now(),
      });
    });

    invalidateDataCache();
  }

  /**
   * Fetch seluruh baris dari tabel Supabase secara paralel dalam batch (5x-8x lebih cepat dari serial).
   * Mengembalikan null jika terjadi error jaringan agar data lokal tidak terhapus oleh fetch gagal.
   */
  private async fetchAllPaginatedParallel<T>(tableName: SyncTableName, pageSize = 1000): Promise<T[] | null> {
    const first = await supabase
      .from(tableName)
      .select("*", { count: "exact" })
      .range(0, pageSize - 1);

    if (first.error) {
      console.error(`[SyncManager] Error fetch ${tableName} page 0:`, first.error.message);
      return null;
    }

    const firstRows = (first.data || []) as T[];
    const totalCount = typeof first.count === "number" ? first.count : firstRows.length;
    if (firstRows.length < pageSize || firstRows.length >= totalCount) {
      return firstRows;
    }

    const offsets: number[] = [];
    for (let from = pageSize; from < totalCount; from += pageSize) {
      offsets.push(from);
    }

    const allPages: T[][] = [firstRows];
    const CONCURRENCY = 6;

    for (let i = 0; i < offsets.length; i += CONCURRENCY) {
      const chunk = offsets.slice(i, i + CONCURRENCY);
      const responses = await Promise.all(
        chunk.map((from) =>
          supabase
            .from(tableName)
            .select("*")
            .range(from, from + pageSize - 1)
        )
      );

      for (const res of responses) {
        if (res.error) {
          console.error(`[SyncManager] Error fetch ${tableName} batch:`, res.error.message);
          return null;
        }
        if (res.data && res.data.length > 0) {
          allPages.push(res.data as T[]);
        }
      }
    }

    return allPages.flat();
  }

  private async replaceTableAtomic(
    tableName: SyncTableName,
    freshData: any[],
    version: number
  ): Promise<void> {
    if (tableName === "kotoba") {
      await db.transaction("rw", [db.kotoba, db.sync_meta], async () => {
        await db.kotoba.clear();
        await db.kotoba.bulkPut(freshData as KotobaItem[]);
        await db.sync_meta.put({
          key: "kotoba",
          version,
          row_count: freshData.length,
          updated_at: Date.now(),
        });
      });
    } else if (tableName === "kanji") {
      await db.transaction("rw", [db.kanji, db.sync_meta], async () => {
        await db.kanji.clear();
        await db.kanji.bulkPut(freshData as KanjiItem[]);
        await db.sync_meta.put({
          key: "kanji",
          version,
          row_count: freshData.length,
          updated_at: Date.now(),
        });
      });
    } else {
      await db.transaction("rw", [db.bunpou, db.sync_meta], async () => {
        await db.bunpou.clear();
        await db.bunpou.bulkPut(freshData as BunpouItem[]);
        await db.sync_meta.put({
          key: "bunpou",
          version,
          row_count: freshData.length,
          updated_at: Date.now(),
        });
      });
    }
  }

  private async fetchRemoteVersionAndCounts(): Promise<{
    versions: Record<SyncTableName, number>;
    counts: Record<SyncTableName, number | null>;
  }> {
    const [verRes, kotobaHead, kanjiHead, bunpouHead] = await Promise.all([
      supabase.from("data_version").select("table_name, version"),
      supabase.from("kotoba").select("id", { count: "exact", head: true }),
      supabase.from("kanji").select("id", { count: "exact", head: true }),
      supabase.from("bunpou").select("id", { count: "exact", head: true }),
    ]);

    const versions: Record<SyncTableName, number> = { kotoba: 1, kanji: 1, bunpou: 1 };
    if (!verRes.error && verRes.data) {
      for (const row of verRes.data) {
        if (row.table_name === "kotoba" || row.table_name === "kanji" || row.table_name === "bunpou") {
          versions[row.table_name as SyncTableName] = Number(row.version) || 1;
        }
      }
    }

    const counts: Record<SyncTableName, number | null> = {
      kotoba: !kotobaHead.error && typeof kotobaHead.count === "number" ? kotobaHead.count : null,
      kanji: !kanjiHead.error && typeof kanjiHead.count === "number" ? kanjiHead.count : null,
      bunpou: !bunpouHead.error && typeof bunpouHead.count === "number" ? bunpouHead.count : null,
    };

    return { versions, counts };
  }

  /**
   * Cek perubahan dari Supabase (berdasarkan data_version & jumlah baris) secara paralel.
   * Jika ada perubahan: bersihkan tabel lama di Dexie terlebih dahulu lalu simpan data baru.
   */
  async checkRemoteChanges(force = false): Promise<SyncTableName[]> {
    if (this.checkPromise) return this.checkPromise;
    if (!this.isSupabaseConfigured() || (typeof navigator !== "undefined" && !navigator.onLine)) {
      this.setStatus({ state: "offline", message: "Tidak ada koneksi internet" });
      return [];
    }

    this.checkPromise = (async () => {
      this.lastRemoteCheckAt = Date.now();
      this.setStatus({ state: "checking", message: "Memeriksa pembaruan data..." });

      try {
        const [remote, localCounts, localMetas] = await Promise.all([
          this.fetchRemoteVersionAndCounts(),
          this.refreshLocalCounts(),
          db.sync_meta.bulkGet(["kotoba", "kanji", "bunpou"]),
        ]);

        const metaMap = {
          kotoba: localMetas[0],
          kanji: localMetas[1],
          bunpou: localMetas[2],
        };

        const tablesToUpdate: SyncTableName[] = [];
        for (const tbl of ["kotoba", "kanji", "bunpou"] as SyncTableName[]) {
          const localCount = localCounts[tbl];
          const remoteCount = remote.counts[tbl];
          const localVersion = metaMap[tbl]?.version ?? 0;
          const remoteVersion = remote.versions[tbl];

          const isMissing = localCount === 0 && (remoteCount === null || remoteCount > 0);
          const versionChanged = remoteVersion > localVersion;
          const countChanged = remoteCount !== null && remoteCount !== localCount;

          if (force || isMissing || versionChanged || countChanged) {
            tablesToUpdate.push(tbl);
          }
        }

        if (tablesToUpdate.length === 0) {
          this.setStatus({
            state: "ready",
            message: "Data offline sudah paling baru",
            updatedTables: [],
          });
          return [];
        }

        this.setStatus({
          state: "syncing",
          message: `Memperbarui ${tablesToUpdate.join(", ")} ke cache offline...`,
        });

        const updated: SyncTableName[] = [];
        await Promise.all(
          tablesToUpdate.map(async (tbl) => {
            const freshData = await this.fetchAllPaginatedParallel<any>(tbl);
            if (freshData && freshData.length > 0) {
              await this.replaceTableAtomic(tbl, freshData, remote.versions[tbl]);
              updated.push(tbl);
            }
          })
        );

        await this.refreshLocalCounts();

        if (updated.length > 0) {
          this.broadcastUpdate(updated);
          this.setStatus({
            state: "ready",
            message: `Data offline diperbarui (${updated.join(", ")})`,
            lastSyncedAt: Date.now(),
            updatedTables: updated,
          });
        } else {
          this.setStatus({ state: "ready", message: "Menggunakan cache offline" });
        }

        return updated;
      } catch (err) {
        console.warn("[SyncManager] Gagal cek pembaruan remote:", err);
        this.setStatus({ state: "error", message: "Gagal sinkronisasi, memakai cache lokal" });
        return [];
      } finally {
        this.checkPromise = null;
      }
    })();

    return this.checkPromise;
  }

  /**
   * Tarik ulang paksa seluruh data (Kotoba, Kanji, Bunpou) dari Supabase:
   * membersihkan tiap tabel di Dexie lalu memasukkan data terbaru secara paralel.
   */
  async forceFullResync(): Promise<SyncTableName[]> {
    if (this.syncAllPromise) return this.syncAllPromise;
    this.syncAllPromise = this.checkRemoteChanges(true).finally(() => {
      this.syncAllPromise = null;
    });
    return this.syncAllPromise;
  }

  async pullAllFromSupabase(): Promise<void> {
    await this.forceFullResync();
  }

  async pullBunpou(): Promise<void> {
    if (this.syncBunpouPromise) return this.syncBunpouPromise;
    this.syncBunpouPromise = (async () => {
      try {
        if (!this.isSupabaseConfigured() || !navigator.onLine) return;
        const [verRes, bunpouData] = await Promise.all([
          supabase.from("data_version").select("version").eq("table_name", "bunpou").maybeSingle(),
          this.fetchAllPaginatedParallel<BunpouItem>("bunpou"),
        ]);
        if (bunpouData && bunpouData.length > 0) {
          const remoteVer = Number(verRes.data?.version) || 1;
          await this.replaceTableAtomic("bunpou", bunpouData, remoteVer);
          await this.refreshLocalCounts();
          this.broadcastUpdate(["bunpou"]);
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
   * Panggil setelah AdminDashboard melakukan edit/hapus lokal agar cache RAM langsung segar.
   */
  notifyLocalMutation(tables: SyncTableName[]): void {
    this.broadcastUpdate(tables);
    void this.refreshLocalCounts();
  }
}

export const syncManager = new SyncManager();
