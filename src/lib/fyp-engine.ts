import contextPoolData from '@/data/fyp/context-pool.json';
import customPackRaw from '@/data/fyp/custom-pack.json';
import {
  FYP_KANJI_BANK,
  FYP_QUIZ_BANK,
  FYP_SURPRISE_BANK,
  type FypKanjiCardData,
  type FypQuizCardData,
  type FypSurpriseCardData,
} from '@/lib/fyp-content';

export interface VocabHint {
  word: string;
  reading: string;
  meaning: string;
}

export interface FypContextCardData {
  id: string;
  sourceCardId?: string;
  level: 'N3' | 'N4' | 'A2.2';
  sourceLabel: string;
  jp: string;
  ttsText: string;
  meaning: string;
  grammarTitle: string;
  grammarNote: string;
  vocabHints: VocabHint[];
}

export interface FypStreakCardData {
  id: string;
  milestone: number;
  title: string;
  subtitle: string;
}

export type FypFeedCard =
  | { uid: string; type: 'context'; data: FypContextCardData }
  | { uid: string; type: 'quiz'; data: FypQuizCardData }
  | { uid: string; type: 'kanji_decomp'; data: FypKanjiCardData }
  | { uid: string; type: 'surprise'; data: FypSurpriseCardData }
  | { uid: string; type: 'streak'; data: FypStreakCardData };

export type FypLevelFilter = 'all' | 'N3' | 'A2_N4';

const customPack = Array.isArray(customPackRaw) ? (customPackRaw as Array<Record<string, any>>) : [];

const CUSTOM_CONTEXT = customPack
  .filter((x) => x._type === 'context')
  .map((x) => x as unknown as FypContextCardData);
const CUSTOM_QUIZ = customPack
  .filter((x) => x._type === 'quiz')
  .map((x) => x as unknown as FypQuizCardData);
const CUSTOM_KANJI = customPack
  .filter((x) => x._type === 'kanji_decomp')
  .map((x) => x as unknown as FypKanjiCardData);
const CUSTOM_SURPRISE = customPack
  .filter((x) => x._type === 'surprise')
  .map((x) => x as unknown as FypSurpriseCardData);

const ALL_CONTEXT = [...CUSTOM_CONTEXT, ...(contextPoolData as FypContextCardData[])];
const ALL_QUIZ = [...CUSTOM_QUIZ, ...FYP_QUIZ_BANK];
const ALL_KANJI = [...CUSTOM_KANJI, ...FYP_KANJI_BANK];
const ALL_SURPRISE = [...CUSTOM_SURPRISE, ...FYP_SURPRISE_BANK];

function pickRandom<T>(arr: T[], excludeIds?: Set<string>, getId?: (item: T) => string): T {
  if (excludeIds && getId) {
    const fresh = arr.filter((x) => !excludeIds.has(getId(x)));
    if (fresh.length > 0) {
      return fresh[Math.floor(Math.random() * fresh.length)];
    }
  }
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Generates an interleaved FYP feed batch:
 * - ~60% Context cards
 * - ~20% 1-Tap A/B Quiz cards
 * - ~10% Kanji Visual Decomposition cards
 * - ~10% Surprise / Streak cards
 * Guarantees no two consecutive cards share the same card type.
 */
export function generateFypBatch(
  count: number,
  options: {
    levelFilter: FypLevelFilter;
    seenIds: Set<string>;
    startGlobalIndex: number;
    lastType?: FypFeedCard['type'];
  }
): FypFeedCard[] {
  const { levelFilter, seenIds, startGlobalIndex } = options;
  let prevType: FypFeedCard['type'] | undefined = options.lastType;

  const contextPool = ALL_CONTEXT.filter((c) => {
    if (levelFilter === 'N3') return c.level === 'N3';
    if (levelFilter === 'A2_N4') return c.level !== 'N3';
    return true;
  });

  const quizPool = ALL_QUIZ.filter((q) => {
    if (levelFilter === 'N3') return q.level === 'N3';
    if (levelFilter === 'A2_N4') return q.level !== 'N3';
    return true;
  });

  const batch: FypFeedCard[] = [];

  for (let i = 0; i < count; i++) {
    const globalIdx = startGlobalIndex + i;

    // Inject a streak milestone card cleanly every 12 cards (if previous wasn't streak/surprise)
    if (globalIdx > 0 && globalIdx % 12 === 0 && prevType !== 'streak' && prevType !== 'surprise') {
      const uid = `streak-${globalIdx}-${Math.random().toString(36).slice(2, 6)}`;
      batch.push({
        uid,
        type: 'streak',
        data: {
          id: uid,
          milestone: globalIdx,
          title: `${globalIdx} Kartu Terlewati!`,
          subtitle: 'Tanpa kerasa, otakmu baru saja menyerap pola kalimat & kanji alami.',
        },
      });
      prevType = 'streak';
      continue;
    }

    // Weighted selection: 60% context, 20% quiz, 10% kanji, 10% surprise (never repeating prevType)
    const candidates: { type: 'context' | 'quiz' | 'kanji_decomp' | 'surprise'; weight: number }[] = [
      { type: 'context', weight: 60 },
      { type: 'quiz', weight: 20 },
      { type: 'kanji_decomp', weight: 10 },
      { type: 'surprise', weight: 10 },
    ];

    const allowed = candidates.filter((c) => c.type !== prevType);
    const totalWeight = allowed.reduce((sum, c) => sum + c.weight, 0);
    let roll = Math.random() * totalWeight;
    let chosenType = allowed[0].type;
    for (const c of allowed) {
      roll -= c.weight;
      if (roll <= 0) {
        chosenType = c.type;
        break;
      }
    }

    const uid = `${chosenType}-${globalIdx}-${Math.random().toString(36).slice(2, 6)}`;

    if (chosenType === 'context') {
      const item = pickRandom(contextPool.length ? contextPool : ALL_CONTEXT, seenIds, (x) => x.id);
      seenIds.add(item.id);
      batch.push({ uid, type: 'context', data: item });
    } else if (chosenType === 'quiz') {
      const item = pickRandom(quizPool.length ? quizPool : ALL_QUIZ, seenIds, (x) => x.id);
      seenIds.add(item.id);
      batch.push({ uid, type: 'quiz', data: item });
    } else if (chosenType === 'kanji_decomp') {
      const item = pickRandom(ALL_KANJI, seenIds, (x) => x.id);
      seenIds.add(item.id);
      batch.push({ uid, type: 'kanji_decomp', data: item });
    } else {
      const item = pickRandom(ALL_SURPRISE, seenIds, (x) => x.id);
      seenIds.add(item.id);
      batch.push({ uid, type: 'surprise', data: item });
    }

    prevType = chosenType;
  }

  return batch;
}
