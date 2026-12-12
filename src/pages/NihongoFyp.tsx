import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Bookmark, Flame, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { playCueBeep } from '@/lib/fyp-audio';
import {
  prefetchJapaneseAudio,
  speakJapanese,
  stopSpeaking,
  warmupSpeechEngine,
} from '@/lib/tts';
import {
  generateFypBatch,
  type FypFeedCard,
  type FypLevelFilter,
} from '@/lib/fyp-engine';
import {
  loadFypBookmarks,
  loadTodaySwipeCount,
  removeFypBookmark,
  saveTodaySwipeCount,
  toggleFypBookmark,
  type FypBookmarkItem,
} from '@/lib/fyp-storage';
import { FypCardView } from '@/components/fyp/FypCardView';

const BATCH_SIZE = 18;

function getCardSpeechText(card: FypFeedCard): string | null {
  if (card.type === 'context') return card.data.ttsText;
  if (card.type === 'kanji_decomp') return card.data.exampleWord;
  if (card.type === 'surprise') return card.data.jp;
  return null;
}

function toBookmarkPayload(card: FypFeedCard): Omit<FypBookmarkItem, 'savedAt'> | null {
  if (card.type === 'context') {
    return {
      id: card.data.id,
      type: 'context',
      jp: card.data.jp,
      meaning: card.data.meaning,
      note: card.data.grammarNote,
      level: card.data.level,
      sourceCardId: card.data.sourceCardId,
    };
  }
  if (card.type === 'quiz') {
    return {
      id: card.data.id,
      type: 'quiz',
      jp: card.data.fullSentence,
      meaning: card.data.promptId,
      note: card.data.explanation,
      level: card.data.level,
    };
  }
  if (card.type === 'kanji_decomp') {
    return {
      id: card.data.id,
      type: 'kanji_decomp',
      jp: `${card.data.kanji} (${card.data.exampleWord})`,
      meaning: card.data.meaning,
      note: card.data.story,
      level: card.data.level,
    };
  }
  if (card.type === 'surprise') {
    return {
      id: card.data.id,
      type: 'surprise',
      jp: card.data.jp,
      meaning: card.data.meaning,
      note: card.data.note,
      level: card.data.tag,
    };
  }
  return null;
}

export default function NihongoFyp() {
  const seenIdsRef = useRef<Set<string>>(new Set());
  const visitedUidsRef = useRef<Set<string>>(new Set());
  const feedContainerRef = useRef<HTMLDivElement | null>(null);

  const [levelFilter, setLevelFilter] = useState<FypLevelFilter>('all');
  const [cards, setCards] = useState<FypFeedCard[]>(() =>
    generateFypBatch(BATCH_SIZE, {
      levelFilter: 'all',
      seenIds: seenIdsRef.current,
      startGlobalIndex: 0,
    })
  );
  const cardsRef = useRef<FypFeedCard[]>(cards);

  const [activeUid, setActiveUid] = useState<string>(() => cards[0]?.uid || '');
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [quizChoiceMap, setQuizChoiceMap] = useState<Record<string, 0 | 1>>({});
  const [bookmarks, setBookmarks] = useState<FypBookmarkItem[]>(() => loadFypBookmarks());
  const [todaySwipes, setTodaySwipes] = useState<number>(() => loadTodaySwipeCount());
  const [isMuted, setIsMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [showBookmarksSheet, setShowBookmarksSheet] = useState(false);

  const bookmarkedIds = useMemo(() => new Set(bookmarks.map((b) => b.id)), [bookmarks]);

  const activeCard = useMemo(
    () => cards.find((c) => c.uid === activeUid) || cards[0],
    [cards, activeUid]
  );

  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  // Reset feed cleanly when level filter changes
  const changeFilter = (nextFilter: FypLevelFilter) => {
    stopSpeaking();
    seenIdsRef.current = new Set();
    visitedUidsRef.current = new Set();
    const fresh = generateFypBatch(BATCH_SIZE, {
      levelFilter: nextFilter,
      seenIds: seenIdsRef.current,
      startGlobalIndex: 0,
    });
    setLevelFilter(nextFilter);
    setCards(fresh);
    setRevealedMap({});
    setQuizChoiceMap({});
    if (fresh[0]) {
      setActiveUid(fresh[0].uid);
      visitedUidsRef.current.add(fresh[0].uid);
    }
    feedContainerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  // Unlock browser audio on first pointer interaction
  const unlockAudio = useCallback(() => {
    if (audioUnlocked) return;
    setAudioUnlocked(true);
    warmupSpeechEngine();
    if (!isMuted && activeCard) {
      const speech = getCardSpeechText(activeCard);
      if (speech) speakJapanese(speech, { ignoreMute: true });
    }
  }, [audioUnlocked, isMuted, activeCard]);

  // Observe visible card during vertical snap scrolling
  useEffect(() => {
    const container = feedContainerRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const uid = (entry.target as HTMLElement).dataset.uid;
            if (uid) setActiveUid(uid);
          }
        }
      },
      { root: container, threshold: 0.6 }
    );

    const sections = container.querySelectorAll('section[data-uid]');
    sections.forEach((sec) => observer.observe(sec));

    return () => observer.disconnect();
  }, [cards]);

  // Track swipe count & append infinite scroll batch when nearing feed end
  useEffect(() => {
    if (!activeUid) return;

    if (!visitedUidsRef.current.has(activeUid)) {
      visitedUidsRef.current.add(activeUid);
      setTodaySwipes((prev) => {
        const next = prev + 1;
        saveTodaySwipeCount(next);
        return next;
      });
    }

    const currentCards = cardsRef.current;
    const activeIdx = currentCards.findIndex((c) => c.uid === activeUid);
    if (activeIdx >= 0 && activeIdx >= currentCards.length - 5) {
      setCards((prev) => [
        ...prev,
        ...generateFypBatch(BATCH_SIZE, {
          levelFilter,
          seenIds: seenIdsRef.current,
          startGlobalIndex: prev.length,
          lastType: prev[prev.length - 1]?.type,
        }),
      ]);
    }
  }, [activeUid, levelFilter]);

  // Auto-play Japanese audio once whenever active card snaps into view & prefetch upcoming cards
  useEffect(() => {
    const currentCards = cardsRef.current;
    const activeIdx = currentCards.findIndex((c) => c.uid === activeUid);
    const card = activeIdx >= 0 ? currentCards[activeIdx] : undefined;
    if (!card || isMuted) return;

    if (card.type === 'streak') {
      playCueBeep('reveal');
    } else {
      const speech = getCardSpeechText(card);
      if (speech) {
        speakJapanese(speech, { ignoreMute: true });
      }
    }

    const upcomingTexts = currentCards
      .slice(activeIdx + 1, activeIdx + 3)
      .map((c) => (c.type === 'quiz' ? c.data.fullSentence : getCardSpeechText(c)))
      .filter((t): t is string => Boolean(t));
    if (upcomingTexts.length > 0) {
      void prefetchJapaneseAudio(upcomingTexts);
    }
  }, [activeUid, isMuted]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const scrollToOffset = useCallback(
    (delta: number) => {
      const container = feedContainerRef.current;
      if (!container || !activeCard) return;
      const idx = cards.findIndex((c) => c.uid === activeCard.uid);
      const targetIdx = Math.max(0, Math.min(cards.length - 1, idx + delta));
      const targetEl = container.querySelector(`section[data-uid="${cards[targetIdx].uid}"]`);
      targetEl?.scrollIntoView({ behavior: 'smooth' });
    },
    [cards, activeCard]
  );

  // Keyboard support: ArrowDown/ArrowUp/j/k
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showBookmarksSheet) return;
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        unlockAudio();
        scrollToOffset(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        unlockAudio();
        scrollToOffset(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [scrollToOffset, showBookmarksSheet, unlockAudio]);

  const handleSelectQuiz = (card: FypFeedCard, optionIdx: 0 | 1) => {
    if (card.type !== 'quiz') return;
    setAudioUnlocked(true);
    setQuizChoiceMap((prev) => ({ ...prev, [card.uid]: optionIdx }));
    if (!isMuted) {
      playCueBeep(optionIdx === card.data.correctIndex ? 'reveal' : 'tick');
      speakJapanese(card.data.fullSentence, { ignoreMute: true });
    }
  };

  const handleBookmark = async (card: FypFeedCard) => {
    const payload = toBookmarkPayload(card);
    if (!payload) return;
    const next = await toggleFypBookmark(payload);
    setBookmarks(next);
  };

  return (
    <div
      onPointerDown={unlockAudio}
      className="h-[100dvh] w-full bg-[#09090b] text-zinc-100 flex justify-center relative overflow-hidden"
    >
      {/* Centered TikTok-Proportion Feed Container */}
      <div className="relative w-full max-w-[480px] h-full sm:border-x sm:border-white/10 bg-zinc-950">
        {/* Floating Minimal Top Bar */}
        <header className="absolute top-0 inset-x-0 z-30 px-3 pt-3 pb-2 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 via-black/40 to-transparent pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <Link
              to="/"
              onClick={() => stopSpeaking()}
              className="w-9 h-9 rounded-full bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/20 transition-colors"
              title="Kembali ke Dashboard"
            >
              <ArrowLeft className="w-4 h-4" />
            </Link>

            <div className="flex items-center bg-white/10 backdrop-blur-md border border-white/15 rounded-full p-0.5 text-[11px] font-bold">
              {(
                [
                  { id: 'all', label: 'FYP' },
                  { id: 'N3', label: 'N3' },
                  { id: 'A2_N4', label: 'A2–N4' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => changeFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-full transition-colors cursor-pointer ${
                    levelFilter === tab.id ? 'bg-lime-400 text-zinc-950' : 'text-zinc-300 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            <span
              className="px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-bold text-lime-300 inline-flex items-center gap-1"
              title="Total swipe hari ini"
            >
              <Flame className="w-3.5 h-3.5" />
              {todaySwipes}
            </span>

            <button
              type="button"
              onClick={() => setShowBookmarksSheet(true)}
              className="px-2.5 py-1 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-bold text-amber-300 inline-flex items-center gap-1 hover:bg-white/20 cursor-pointer"
              title="Lihat Bookmark"
            >
              <Bookmark className="w-3.5 h-3.5" fill={bookmarks.length > 0 ? 'currentColor' : 'none'} />
              {bookmarks.length}
            </button>

            <button
              type="button"
              onClick={() => {
                setIsMuted((m) => {
                  if (!m) stopSpeaking();
                  return !m;
                });
              }}
              className="w-9 h-9 rounded-full bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/20 cursor-pointer"
              title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* One-tap browser audio unlock hint (disappears on first tap) */}
        {!audioUnlocked && !isMuted && (
          <button
            type="button"
            onClick={unlockAudio}
            className="absolute top-14 left-1/2 -translate-x-1/2 z-30 px-3 py-1 rounded-full bg-lime-400 text-zinc-950 text-[11px] font-bold shadow-lg animate-pulse cursor-pointer"
          >
            Ketuk layar sekali untuk aktifkan auto-audio
          </button>
        )}

        {/* Vertical Snap Scroll Feed */}
        <div
          ref={feedContainerRef}
          className="h-full w-full overflow-y-scroll snap-y snap-mandatory hide-scrollbar"
        >
          {cards.map((card) => {
            const bookmarkPayload = toBookmarkPayload(card);
            const isBookmarked = bookmarkPayload ? bookmarkedIds.has(bookmarkPayload.id) : false;

            return (
              <FypCardView
                key={card.uid}
                card={card}
                isRevealed={Boolean(revealedMap[card.uid])}
                quizChoice={quizChoiceMap[card.uid]}
                isBookmarked={isBookmarked}
                onToggleReveal={() => {
                  setRevealedMap((prev) => ({ ...prev, [card.uid]: !prev[card.uid] }));
                }}
                onSelectQuiz={(optIdx) => handleSelectQuiz(card, optIdx)}
                onReplayAudio={() => {
                  setAudioUnlocked(true);
                  const speech =
                    card.type === 'quiz' ? card.data.fullSentence : getCardSpeechText(card);
                  if (speech) speakJapanese(speech, { ignoreMute: true });
                }}
                onToggleBookmark={() => handleBookmark(card)}
                onNextCard={() => scrollToOffset(1)}
              />
            );
          })}
        </div>

        {/* Saved Bookmarks Slide-Up Sheet */}
        {showBookmarksSheet && (
          <div
            className="absolute inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-end"
            onClick={() => setShowBookmarksSheet(false)}
          >
            <div
              className="w-full max-h-[78dvh] bg-zinc-900 border-t border-white/15 rounded-t-2xl p-4 flex flex-col gap-3 animate-fade-in-up"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-base text-white">Dek Bookmark ({bookmarks.length})</h2>
                  <p className="text-[11px] text-zinc-400">
                    Disimpan lokal &amp; ditandai ke progress flashcard MyKaado
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBookmarksSheet(false)}
                  className="p-2 rounded-full bg-white/10 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {bookmarks.length === 0 ? (
                <p className="text-sm text-zinc-400 py-8 text-center">
                  Belum ada kartu disimpan. Tap ikon bookmark di kanan layar saat scroll FYP.
                </p>
              ) : (
                <div className="overflow-y-auto divide-y divide-white/10 space-y-1 pr-1">
                  {bookmarks.map((b) => (
                    <div key={b.id} className="py-3 flex items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-white/10 text-lime-300">
                          {b.level}
                        </span>
                        <p className="jp-text text-lg text-white">{b.jp}</p>
                        <p className="text-xs text-zinc-300">{b.meaning}</p>
                        {b.note && <p className="text-[11px] text-zinc-500">{b.note}</p>}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => speakJapanese(b.jp, { ignoreMute: true })}
                          className="p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
                          title="Putar audio"
                        >
                          <Volume2 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setBookmarks(removeFypBookmark(b.id))}
                          className="p-2 rounded-full bg-white/10 text-rose-400 hover:bg-rose-500/20 cursor-pointer"
                          title="Hapus"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
