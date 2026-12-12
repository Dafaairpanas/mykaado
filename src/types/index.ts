export interface KotobaItem {
  id: string;
  kanji: string;
  kana: string;
  romaji: string;
  meaning: string;
  level: string;
  priority: number;
  source?: string;
  chapter: string;
  isExtra?: boolean;
  type?: string;
  transitivity?: string | null;
  semantic?: string;
  data4?: string | null;
}

export interface KanjiItem {
  id: string;
  kanji: string;
  onyomi: string;
  kunyomi: string;
  meaning: string;
  level: string;
}

export interface BunpouItem {
  id: string;
  source?: string;
  chapter: string;
  level: string;
  title: string;
  meaning: string;
  formula_template?: string;
  formula?: string;
  explanation?: string;
  ui_notes?: string;
  variables?: Record<string, any>;
  examples: { jp: string; id: string }[];
  tags: string[];
}

export interface SyncMeta {
  key: string;
  version: number;
  updated_at: number;
  row_count?: number;
  signature?: string;
}

export interface JFTQuestion {
  id: number;
  type: "dokkai" | "choukai" | "gambar" | "standard";
  category: string;
  story: string;
  image: string;
  audio: string;
  question: string;
  options: string[];
  correctAnswerIndex: number;
  explanation: string;
}

// Database schema types
export interface FSRSProgress {
  card_id: string;      // ID dari kotoba/kanji/custom (contoh: 'ir-a1-01-001')
  type: "kotoba" | "kanji" | "custom";
  state: number;        // 0=New, 1=Learning, 2=Review, 3=Relearning
  due: Date;            // Tanggal jadwal review selanjutnya
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;
  last_review: Date | null;
  unmastered?: boolean;
}

export interface ReviewHistory {
  id?: number;          // Auto-increment
  card_id: string;
  rating: number;       // 1=Again, 2=Hard, 3=Good, 4=Easy
  review_duration_ms: number;
  reviewed_at: Date;
}

// Custom Deck (Anki-style) schema types
export interface CustomDeck {
  id: string;
  name: string;
  description?: string;
  color?: string;
  parent_id?: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface CustomCard {
  id: string;
  deck_id: string;
  kanji: string;
  kana: string;
  romaji?: string;
  meaning: string;
  notes?: string;
  created_at: Date;
  updated_at: Date;
}
