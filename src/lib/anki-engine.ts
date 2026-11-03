import { fsrs, generatorParameters, Rating, State, Card } from "ts-fsrs";
import { db } from "./db";
import type { CustomDeck, CustomCard, FSRSProgress } from "@/types";

const params = generatorParameters({ enable_fuzz: true, maximum_interval: 36500 });
const f = fsrs(params);

export interface CustomReviewCard {
  card: CustomCard;
  progress: FSRSProgress;
}

export interface DeckStats {
  total: number;
  newCount: number;
  learningCount: number;
  reviewCount: number;
  dueToday: number;
}

export interface DeckTreeNode {
  deck: CustomDeck;
  stats: DeckStats;      // Aggregated (including subdecks)
  ownStats: DeckStats;   // Only cards in this deck directly
  subdecks: DeckTreeNode[];
}

export function formatInterval(dueDate: Date, now: Date = new Date()): string {
  const diffMs = Math.max(0, dueDate.getTime() - now.getTime());
  const diffMinutes = Math.round(diffMs / 60000);
  const diffHours = Math.round(diffMs / 3600000);
  const diffDays = Math.round(diffMs / 86400000);

  if (diffMinutes < 1) return "< 1m";
  if (diffMinutes < 60) return `${diffMinutes}m`;
  if (diffHours < 24) return `${diffHours}j`;
  if (diffDays < 30) return `${diffDays}h`;
  if (diffDays < 365) return `${(diffDays / 30).toFixed(1).replace(/\.0$/, "")}bln`;
  return `${(diffDays / 365).toFixed(1).replace(/\.0$/, "")}thn`;
}

export function getCardFsrsInstance(progress: FSRSProgress): Card {
  return {
    due: progress.due ? new Date(progress.due) : new Date(),
    stability: progress.stability || 0,
    difficulty: progress.difficulty || 0,
    elapsed_days: progress.elapsed_days || 0,
    scheduled_days: progress.scheduled_days || 0,
    reps: progress.reps || 0,
    lapses: progress.lapses || 0,
    state: (progress.state as State) ?? State.New,
    last_review: progress.last_review ? new Date(progress.last_review) : undefined,
    learning_steps: 0,
  };
}

export class AnkiEngine {
  /**
   * Mengambil ID deck ini dan seluruh ID subdeck di bawahnya secara rekursif
   */
  static async getAllDescendantDeckIds(deckId: string): Promise<string[]> {
    const allDecks = await db.custom_decks.toArray();
    const result: string[] = [deckId];

    const findChildren = (pid: string) => {
      const children = allDecks.filter((d) => d.parent_id === pid);
      for (const child of children) {
        result.push(child.id);
        findChildren(child.id);
      }
    };

    findChildren(deckId);
    return result;
  }

  /**
   * Menghitung statistik kartu untuk sebuah deck (New, Learning, Review, Due)
   * Secara default menyertakan seluruh subdeck jika ada!
   */
  static async getDeckStats(deckId: string, recursive = true): Promise<DeckStats> {
    const deckIds = recursive ? await this.getAllDescendantDeckIds(deckId) : [deckId];
    const cards = await db.custom_cards.where("deck_id").anyOf(deckIds).toArray();
    const total = cards.length;
    if (total === 0) {
      return { total: 0, newCount: 0, learningCount: 0, reviewCount: 0, dueToday: 0 };
    }

    const cardIds = cards.map((c) => c.id);
    const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
    const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

    const now = new Date();
    let newCount = 0;
    let learningCount = 0;
    let reviewCount = 0;

    for (const card of cards) {
      const p = progressMap.get(card.id);
      if (!p || p.state === State.New) {
        newCount++;
      } else if (p.state === State.Learning || p.state === State.Relearning) {
        learningCount++;
      } else if (p.state === State.Review) {
        if (new Date(p.due) <= now) {
          reviewCount++;
        }
      }
    }

    return {
      total,
      newCount,
      learningCount,
      reviewCount,
      dueToday: newCount + learningCount + reviewCount,
    };
  }

  /**
   * Mengambil struktur hierarki Deck (Parent -> Subdecks) beserta statistiknya
   */
  static async getDeckTree(): Promise<DeckTreeNode[]> {
    const allDecks = await db.custom_decks.orderBy("created_at").reverse().toArray();

    // Map deck ID to node
    const nodeMap = new Map<string, DeckTreeNode>();
    for (const deck of allDecks) {
      const ownStats = await this.getDeckStats(deck.id, false);
      const stats = await this.getDeckStats(deck.id, true);
      nodeMap.set(deck.id, {
        deck,
        stats,
        ownStats,
        subdecks: [],
      });
    }

    const roots: DeckTreeNode[] = [];
    for (const deck of allDecks) {
      const node = nodeMap.get(deck.id)!;
      if (deck.parent_id && nodeMap.has(deck.parent_id)) {
        nodeMap.get(deck.parent_id)!.subdecks.push(node);
      } else {
        roots.push(node);
      }
    }

    return roots;
  }

  /**
   * Mengambil semua deck (flat list) untuk dropdown pilihan parent
   */
  static async getAllDecks(): Promise<CustomDeck[]> {
    return await db.custom_decks.orderBy("created_at").reverse().toArray();
  }

  /**
   * Mengambil kartu yang siap dipelajari hari ini untuk deck (termasuk subdecks jika ada)
   * Secara default mengacak kartu baru (shuffleNew) agar tidak kaku sesuai urutan file
   */
  static async getDueCardsForDeck(
    deckId: string,
    limit = 100,
    options: { shuffleNew?: boolean; shuffleAll?: boolean } = { shuffleNew: true }
  ): Promise<CustomReviewCard[]> {
    const now = new Date();
    const deckIds = await this.getAllDescendantDeckIds(deckId);
    const cards = await db.custom_cards.where("deck_id").anyOf(deckIds).toArray();
    if (cards.length === 0) return [];

    const cardIds = cards.map((c) => c.id);
    const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
    const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

    const dueCards: CustomReviewCard[] = [];

    for (const card of cards) {
      let progress = progressMap.get(card.id);
      if (!progress) {
        progress = {
          card_id: card.id,
          type: "custom",
          state: State.New,
          due: now,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          last_review: null,
        };
      }

      const dueDate = new Date(progress.due);
      if (dueDate <= now || progress.state === State.New) {
        dueCards.push({ card, progress });
      }

      if (dueCards.length >= limit) break;
    }

    if (options.shuffleAll) {
      for (let i = dueCards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [dueCards[i], dueCards[j]] = [dueCards[j], dueCards[i]];
      }
      return dueCards;
    }

    // Group by state: Relearning -> Review -> Learning -> New
    const relearning: CustomReviewCard[] = [];
    const review: CustomReviewCard[] = [];
    const learning: CustomReviewCard[] = [];
    const newCards: CustomReviewCard[] = [];

    for (const item of dueCards) {
      if (item.progress.state === State.Relearning) relearning.push(item);
      else if (item.progress.state === State.Review) review.push(item);
      else if (item.progress.state === State.Learning) learning.push(item);
      else newCards.push(item);
    }

    // Sort review cards by due date
    review.sort((a, b) => new Date(a.progress.due).getTime() - new Date(b.progress.due).getTime());
    learning.sort((a, b) => new Date(a.progress.due).getTime() - new Date(b.progress.due).getTime());
    relearning.sort((a, b) => new Date(a.progress.due).getTime() - new Date(b.progress.due).getTime());

    // Shuffle new cards if requested (default true so user doesn't memorize predictable order)
    if (options.shuffleNew !== false) {
      for (let i = newCards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newCards[i], newCards[j]] = [newCards[j], newCards[i]];
      }
    }

    return [...relearning, ...review, ...learning, ...newCards];
  }

  /**
   * Mengambil kartu jatuh tempo untuk banyak deck sekaligus
   */
  static async getDueCardsForDecks(
    deckIds: string[],
    limit = 500,
    options: { shuffleNew?: boolean; shuffleAll?: boolean } = { shuffleNew: true }
  ): Promise<CustomReviewCard[]> {
    const allDescendantIds = new Set<string>();
    for (const id of deckIds) {
      const descendants = await this.getAllDescendantDeckIds(id);
      descendants.forEach((d) => allDescendantIds.add(d));
    }
    const cards = await db.custom_cards.where("deck_id").anyOf(Array.from(allDescendantIds)).toArray();
    if (cards.length === 0) return [];

    const now = new Date();
    const cardIds = cards.map((c) => c.id);
    const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
    const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

    const dueCards: CustomReviewCard[] = [];
    for (const card of cards) {
      let progress = progressMap.get(card.id);
      if (!progress) {
        progress = {
          card_id: card.id,
          type: "custom",
          state: State.New,
          due: now,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          last_review: null,
        };
      }
      const dueDate = new Date(progress.due);
      if (dueDate <= now || progress.state === State.New) {
        dueCards.push({ card, progress });
      }
      if (dueCards.length >= limit) break;
    }

    if (options.shuffleAll) {
      for (let i = dueCards.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [dueCards[i], dueCards[j]] = [dueCards[j], dueCards[i]];
      }
      return dueCards;
    }

    return dueCards;
  }

  /**
   * Mengambil SELURUH kartu dalam deck & subdecks (Cram Mode / Latihan Bebas berulang kali)
   * Mengabaikan tanggal jatuh tempo sehingga pengguna bisa mengulang kapan saja berkali-kali!
   */
  static async getAllCardsForDeck(deckId: string, shuffle = false): Promise<CustomReviewCard[]> {
    const now = new Date();
    const deckIds = await this.getAllDescendantDeckIds(deckId);
    const cards = await db.custom_cards.where("deck_id").anyOf(deckIds).toArray();
    if (cards.length === 0) return [];

    const cardIds = cards.map((c) => c.id);
    const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
    const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

    const result: CustomReviewCard[] = cards.map((card) => {
      let progress = progressMap.get(card.id);
      if (!progress) {
        progress = {
          card_id: card.id,
          type: "custom",
          state: State.New,
          due: now,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          last_review: null,
        };
      }
      return { card, progress };
    });

    if (shuffle) {
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
    }

    return result;
  }

  /**
   * Mengambil SELURUH kartu untuk banyak deck sekaligus (Cram Mode gabungan)
   */
  static async getAllCardsForDecks(deckIds: string[], shuffle = false): Promise<CustomReviewCard[]> {
    const allDescendantIds = new Set<string>();
    for (const id of deckIds) {
      const descendants = await this.getAllDescendantDeckIds(id);
      descendants.forEach((d) => allDescendantIds.add(d));
    }
    const cards = await db.custom_cards.where("deck_id").anyOf(Array.from(allDescendantIds)).toArray();
    if (cards.length === 0) return [];

    const now = new Date();
    const cardIds = cards.map((c) => c.id);
    const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
    const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

    const result: CustomReviewCard[] = cards.map((card) => {
      let progress = progressMap.get(card.id);
      if (!progress) {
        progress = {
          card_id: card.id,
          type: "custom",
          state: State.New,
          due: now,
          stability: 0,
          difficulty: 0,
          elapsed_days: 0,
          scheduled_days: 0,
          reps: 0,
          lapses: 0,
          last_review: null,
        };
      }
      return { card, progress };
    });

    if (shuffle) {
      for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j], result[i]];
      }
    }

    return result;
  }

  /**
   * Mengambil kartu-kartu sulit (pernah gagal / lapses > 0 atau dalam state Relearning/Learning)
   */
  static async getDifficultCardsForDeck(deckId: string): Promise<CustomReviewCard[]> {
    const all = await this.getAllCardsForDeck(deckId);
    return all.filter(
      (c) =>
        (c.progress.lapses && c.progress.lapses > 0) ||
        c.progress.state === State.Learning ||
        c.progress.state === State.Relearning ||
        (c.progress.difficulty && c.progress.difficulty > 5)
    );
  }

  /**
   * Menghasilkan preview durasi interval untuk 4 tombol rating Anki
   */
  static getIntervalPreviews(progress: FSRSProgress): {
    again: string;
    hard: string;
    good: string;
    easy: string;
  } {
    const now = new Date();
    const fsrsCard = getCardFsrsInstance(progress);
    const schedulingInfo = f.repeat(fsrsCard, now);

    return {
      again: formatInterval(schedulingInfo[Rating.Again].card.due, now),
      hard: formatInterval(schedulingInfo[Rating.Hard].card.due, now),
      good: formatInterval(schedulingInfo[Rating.Good].card.due, now),
      easy: formatInterval(schedulingInfo[Rating.Easy].card.due, now),
    };
  }

  /**
   * Menilai kartu custom dan menyimpan riwayat ke DB
   */
  static async rateCard(
    reviewCard: CustomReviewCard,
    rating: Rating,
    durationMs = 0
  ): Promise<FSRSProgress> {
    const now = new Date();
    const fsrsCard = getCardFsrsInstance(reviewCard.progress);

    const schedulingInfo = f.repeat(fsrsCard, now);
    const nextLog = schedulingInfo[rating as unknown as keyof typeof schedulingInfo] as any;

    const updatedProgress: FSRSProgress = {
      card_id: reviewCard.card.id,
      type: "custom",
      state: nextLog.card.state,
      due: nextLog.card.due,
      stability: nextLog.card.stability,
      difficulty: nextLog.card.difficulty,
      elapsed_days: nextLog.card.elapsed_days,
      scheduled_days: nextLog.card.scheduled_days,
      reps: nextLog.card.reps,
      lapses: nextLog.card.lapses,
      last_review: nextLog.card.last_review || now,
    };

    await db.transaction("rw", db.progress, db.history, async () => {
      await db.progress.put(updatedProgress);
      await db.history.add({
        card_id: reviewCard.card.id,
        rating: rating,
        review_duration_ms: durationMs,
        reviewed_at: now,
      });
    });

    return updatedProgress;
  }

  /**
   * Reset progress belajar satu kartu
   */
  static async resetCardProgress(cardId: string): Promise<void> {
    await db.transaction("rw", db.progress, db.history, async () => {
      await db.progress.delete(cardId);
      await db.history.where("card_id").equals(cardId).delete();
    });
  }

  /**
   * Reset progress belajar seluruh kartu dalam sebuah deck dan semua subdeck di bawahnya
   */
  static async resetDeckProgress(deckId: string): Promise<void> {
    const deckIds = await this.getAllDescendantDeckIds(deckId);
    const cards = await db.custom_cards.where("deck_id").anyOf(deckIds).toArray();
    const cardIds = cards.map((c) => c.id);
    if (cardIds.length === 0) return;

    await db.transaction("rw", db.progress, db.history, async () => {
      await db.progress.where("card_id").anyOf(cardIds).delete();
      await db.history.where("card_id").anyOf(cardIds).delete();
    });
  }

  /**
   * Menghapus deck beserta semua subdeck dan kartunya
   */
  static async deleteDeck(deckId: string): Promise<void> {
    const deckIds = await this.getAllDescendantDeckIds(deckId);
    const cards = await db.custom_cards.where("deck_id").anyOf(deckIds).toArray();
    const cardIds = cards.map((c) => c.id);

    await db.transaction("rw", db.custom_decks, db.custom_cards, db.progress, db.history, async () => {
      if (cardIds.length > 0) {
        await db.progress.where("card_id").anyOf(cardIds).delete();
        await db.history.where("card_id").anyOf(cardIds).delete();
        await db.custom_cards.where("deck_id").anyOf(deckIds).delete();
      }
      await db.custom_decks.where("id").anyOf(deckIds).delete();
    });
  }

  /**
   * Membuat Demo Deck siap pakai lengkap dengan Subdeck
   */
  static async createDemoDeck(): Promise<CustomDeck> {
    const now = new Date();
    const parentId = `deck-${Date.now()}`;
    const sub1Id = `deck-${Date.now()}-sub1`;
    const sub2Id = `deck-${Date.now()}-sub2`;

    // Parent deck
    const parentDeck: CustomDeck = {
      id: parentId,
      name: "SSW Pengolahan Makanan (Parent Deck)",
      description: "Deck utama SSW PM — gabungan dari seluruh subdeck harian",
      color: "#10b981",
      parent_id: null,
      created_at: now,
      updated_at: now,
    };

    // Subdeck 1 (Hari 1)
    const subDeck1: CustomDeck = {
      id: sub1Id,
      name: "Hari 1: Kebersihan & Sanitasi",
      description: "Kotoba sanitasi umum dan kebersihan pakaian kerja",
      color: "#3b82f6",
      parent_id: parentId,
      created_at: new Date(now.getTime() + 10),
      updated_at: new Date(now.getTime() + 10),
    };

    // Subdeck 2 (Hari 2)
    const subDeck2: CustomDeck = {
      id: sub2Id,
      name: "Hari 2: Bahaya & CCP (HACCP)",
      description: "Faktor bahaya fisik/kimia dan titik kendali kritis",
      color: "#f59e0b",
      parent_id: parentId,
      created_at: new Date(now.getTime() + 20),
      updated_at: new Date(now.getTime() + 20),
    };

    const cardsSub1: CustomCard[] = [
      { id: `card-${sub1Id}-1`, deck_id: sub1Id, kanji: "食品衛生", kana: "しょくひんえいせい", romaji: "shokuhin'eisei", meaning: "Kebersihan makanan", created_at: now, updated_at: now },
      { id: `card-${sub1Id}-2`, deck_id: sub1Id, kanji: "作業服", kana: "さぎょうふく", romaji: "sagyoufuku", meaning: "Pakaian kerja/seragam", created_at: now, updated_at: now },
      { id: `card-${sub1Id}-3`, deck_id: sub1Id, kanji: "手洗い", kana: "てあらい", romaji: "tearai", meaning: "Cuci tangan", created_at: now, updated_at: now },
      { id: `card-${sub1Id}-4`, deck_id: sub1Id, kanji: "手袋", kana: "てぶくろ", romaji: "tebukuro", meaning: "Sarung tangan", created_at: now, updated_at: now },
      { id: `card-${sub1Id}-5`, deck_id: sub1Id, kanji: "殺菌", kana: "さっきん", romaji: "sakkin", meaning: "Sterilisasi / pembunuhan kuman", created_at: now, updated_at: now },
    ];

    const cardsSub2: CustomCard[] = [
      { id: `card-${sub2Id}-1`, deck_id: sub2Id, kanji: "重要管理点", kana: "じゅうようかんりてん", romaji: "juuyoukanriten", meaning: "Titik Kendali Kritis (CCP)", created_at: now, updated_at: now },
      { id: `card-${sub2Id}-2`, deck_id: sub2Id, kanji: "危害要因", kana: "きがいよういん", romaji: "kigaiyouin", meaning: "Faktor bahaya (Hazard)", created_at: now, updated_at: now },
      { id: `card-${sub2Id}-3`, deck_id: sub2Id, kanji: "異物混入", kana: "いぶつこんにゅう", romaji: "ibutsukonnyuu", meaning: "Kontaminasi benda asing", created_at: now, updated_at: now },
      { id: `card-${sub2Id}-4`, deck_id: sub2Id, kanji: "原材料", kana: "げんざいりょう", romaji: "genzairyou", meaning: "Bahan baku / material", created_at: now, updated_at: now },
      { id: `card-${sub2Id}-5`, deck_id: sub2Id, kanji: "賞味期限", kana: "しょうみきげん", romaji: "shoumikigen", meaning: "Tanggal kedaluwarsa kualitas", created_at: now, updated_at: now },
    ];

    await db.transaction("rw", db.custom_decks, db.custom_cards, async () => {
      await db.custom_decks.bulkAdd([parentDeck, subDeck1, subDeck2]);
      await db.custom_cards.bulkAdd([...cardsSub1, ...cardsSub2]);
    });

    return parentDeck;
  }
}
