import Dexie, { type Table } from "dexie";
import type { FSRSProgress, ReviewHistory, CustomDeck, CustomCard, KotobaItem, KanjiItem, BunpouItem, SyncMeta } from "@/types";

export interface AudioCacheItem {
  key: string;
  blob: Blob;
  created_at: number;
}

export class MyKaadoDatabase extends Dexie {
  progress!: Table<FSRSProgress, string>;
  history!: Table<ReviewHistory, number>;
  custom_decks!: Table<CustomDeck, string>;
  custom_cards!: Table<CustomCard, string>;
  
  // Content Cache (Sinkron dari Supabase / Offline Cache)
  kotoba!: Table<KotobaItem, string>;
  kanji!: Table<KanjiItem, string>;
  bunpou!: Table<BunpouItem, string>;
  sync_meta!: Table<SyncMeta, string>;
  audio_cache!: Table<AudioCacheItem, string>;

  constructor() {
    super("MyKaadoDB");
    
    // Schema
    this.version(1).stores({
      progress: "card_id, type, state, due", 
      history: "++id, card_id, reviewed_at"
    });

    this.version(2).stores({
      history: "++id, card_id, rating, reviewed_at"
    });

    this.version(3).stores({
      custom_decks: "id, name, created_at, updated_at",
      custom_cards: "id, deck_id, kanji, kana, created_at, updated_at"
    });

    this.version(4).stores({
      custom_decks: "id, parent_id, name, created_at, updated_at",
      custom_cards: "id, deck_id, kanji, kana, created_at, updated_at"
    });

    this.version(5).stores({
      kotoba: "id, source, chapter, level, priority",
      kanji: "id, level",
      bunpou: "id, source, chapter, level",
      sync_meta: "key"
    });

    this.version(6).stores({
      kotoba: "id, source, chapter, level, priority",
      kanji: "id, level",
      bunpou: "id, source, chapter, level",
      sync_meta: "key",
      audio_cache: "key, created_at"
    });
  }
}

export const db = new MyKaadoDatabase();
