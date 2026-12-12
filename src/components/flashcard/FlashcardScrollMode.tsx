import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Rating } from 'ts-fsrs';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Dices,
  Eye,
  EyeOff,
  Flame,
  Layers,
  Lightbulb,
  Palette,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ReviewCard } from '@/lib/fsrs-engine';
import {
  prefetchJapaneseAudio,
  speakJapanese,
  stopSpeaking,
  warmupSpeechEngine,
} from '@/lib/tts';
import {
  playAutoToggle,
  playComboMilestone,
  playCompleteFanfare,
  playHintTick,
  playRateSfx,
  playRevealPop,
  playSwipeTick,
  triggerHaptic,
} from '@/lib/flashcard-scroll-sfx';
import {
  SCROLL_GRADIENT_DB,
  getGradientById,
  pickRandomGradient,
  randomShiftInterval,
  type ScrollGradientTheme,
} from '@/lib/scroll-gradients';

export interface SessionReviewCard extends ReviewCard {
  uid: string;
}

export interface ScrollFlashcardConfig {
  selectedDecks: string[];
  grades: number[];
  levels: string[];
  studyMode: string;
  hideLabel: boolean;
  isBatchEnabled?: boolean;
  batchSize?: number;
  bunpouContentMode?: 'examples' | 'patterns';
  returnPath?: string;
}

const GRADIENT_STORAGE_KEY = 'mykaado_scroll_gradient_v1';
const AUTO_GRADIENT_STORAGE_KEY = 'mykaado_scroll_auto_gradient_v1';
const DAILY_XP_STORAGE_KEY = 'mykaado_scroll_daily_xp_v1';
const XP_PER_LEVEL = 200;
const SPEED_OPTIONS = [1.0, 1.2, 0.8] as const;

const XP_RANKS = ['見習い', '修行中', '熟練', '達人', '伝説'] as const;

function getRankTitle(level: number): string {
  return XP_RANKS[Math.min(XP_RANKS.length - 1, Math.max(0, level - 1))];
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function loadDailyXp(): number {
  try {
    const raw = localStorage.getItem(DAILY_XP_STORAGE_KEY);
    if (!raw) return 0;
    const parsed = JSON.parse(raw);
    if (parsed?.dayKey === getTodayKey() && typeof parsed.xp === 'number') {
      return parsed.xp;
    }
  } catch {
    // Ignore
  }
  return 0;
}

function saveDailyXp(xp: number): void {
  try {
    localStorage.setItem(DAILY_XP_STORAGE_KEY, JSON.stringify({ dayKey: getTodayKey(), xp }));
  } catch {
    // Ignore
  }
}

function loadAutoGradientPref(): boolean {
  try {
    const saved = localStorage.getItem(AUTO_GRADIENT_STORAGE_KEY);
    if (saved === 'false') return false;
  } catch {
    // Ignore
  }
  return true;
}

function loadInitialGradient(autoRandom: boolean): ScrollGradientTheme {
  if (autoRandom) {
    return pickRandomGradient();
  }
  try {
    const savedId = localStorage.getItem(GRADIENT_STORAGE_KEY);
    if (savedId) return getGradientById(savedId);
  } catch {
    // Ignore
  }
  return SCROLL_GRADIENT_DB[0];
}

function renderKanjiWithFadedKana(text: string | undefined | null) {
  if (typeof text !== 'string' || !text) return null;
  const hasKanji = /[\u4E00-\u9FAF\u3400-\u4DBF]/.test(text);
  if (!hasKanji) return <>{text}</>;

  const parts = text.split(/([\u4E00-\u9FAF\u3400-\u4DBF]+)/);
  return (
    <>
      {parts.map((part, i) => {
        if (/^[\u4E00-\u9FAF\u3400-\u4DBF]+$/.test(part)) {
          return <span key={i}>{part}</span>;
        }
        if (part) {
          return (
            <span key={i} className="opacity-45">
              {part}
            </span>
          );
        }
        return null;
      })}
    </>
  );
}

function getJpSizeClass(text: string | undefined | null) {
  if (!text) return 'text-4xl sm:text-5xl leading-tight';
  const len = Array.from(text.trim()).length;
  if (len > 30) return 'text-base sm:text-lg leading-relaxed';
  if (len > 18) return 'text-lg sm:text-xl leading-relaxed';
  if (len > 11) return 'text-xl sm:text-2xl leading-snug';
  if (len > 7) return 'text-2xl sm:text-3xl leading-snug';
  if (len > 4) return 'text-3xl sm:text-4xl leading-snug';
  return 'text-4xl sm:text-5xl leading-tight';
}

function getSubJpSizeClass(text: string | undefined | null) {
  if (!text) return 'text-base';
  const len = Array.from(text.trim()).length;
  if (len > 18) return 'text-xs sm:text-sm leading-relaxed';
  if (len > 10) return 'text-sm sm:text-base leading-snug';
  return 'text-base sm:text-lg leading-snug';
}

function getMeaningSizeClass(text: string | undefined | null) {
  if (!text) return 'text-2xl sm:text-3xl leading-snug';
  const len = text.trim().length;
  if (len > 90) return 'text-xs sm:text-sm leading-relaxed';
  if (len > 50) return 'text-sm sm:text-base leading-relaxed';
  if (len > 28) return 'text-base sm:text-lg leading-snug';
  if (len > 14) return 'text-xl sm:text-2xl leading-snug';
  return 'text-2xl sm:text-3xl leading-snug';
}

function extractSpeechText(card: any): string {
  if (!card) return '';
  if ('formula_template' in card || 'formula' in card) return card.title || '';
  return 'kana' in card && card.kana ? card.kana : card.kanji || '';
}

function buildHintText(card: any, mode: string): string | null {
  if (!card || 'formula_template' in card || 'formula' in card || mode === 'Audio') return null;
  if (mode === 'Reverse') {
    const target = ('kana' in card && card.kana ? card.kana : card.kanji || '').trim();
    if (!target) return null;
    const first = Array.from(target)[0] || '';
    const dots = '•'.repeat(Math.min(4, Math.max(1, Array.from(target).length - 1)));
    return `${first}${dots}`;
  }
  const meaning = (card.meaning || '').trim();
  if (!meaning) return null;
  const firstWord = meaning.split(/[\s,/]+/)[0] || '';
  if (!firstWord) return null;
  return `${firstWord.slice(0, Math.max(2, Math.ceil(firstWord.length / 2)))}…`;
}

function getRatingMeta(rating: Rating): { text: string; xp: number; badgeClass: string } {
  if (rating === Rating.Easy) {
    return {
      text: 'EASY ✓',
      xp: 15,
      badgeClass: 'bg-emerald-400/20 text-emerald-300 border-emerald-400/40',
    };
  }
  if (rating === Rating.Good) {
    return {
      text: 'GOOD 1x',
      xp: 10,
      badgeClass: 'bg-sky-400/20 text-sky-300 border-sky-400/40',
    };
  }
  if (rating === Rating.Hard) {
    return {
      text: 'HARD 2x',
      xp: 6,
      badgeClass: 'bg-amber-400/20 text-amber-300 border-amber-400/40',
    };
  }
  return {
    text: 'AGAIN 3x',
    xp: 3,
    badgeClass: 'bg-rose-400/20 text-rose-300 border-rose-400/40',
  };
}

function getComboBadgeInfo(combo: number): { label: string; styleClass: string } {
  if (combo >= 20) {
    return {
      label: `${combo}x GODLIKE`,
      styleClass: 'bg-fuchsia-500/25 border-fuchsia-400/50 text-fuchsia-200',
    };
  }
  if (combo >= 10) {
    return {
      label: `${combo}x ON FIRE`,
      styleClass: 'bg-orange-500/25 border-orange-400/50 text-orange-200',
    };
  }
  return {
    label: `${combo}x`,
    styleClass: 'bg-amber-400/20 border-amber-400/40 text-amber-300',
  };
}

interface FloatingBurst {
  id: number;
  x: number;
  y: number;
  label: string;
  tilt: number;
}

interface FlashcardScrollModeProps {
  cards: SessionReviewCard[];
  currentIndex: number;
  setCurrentIndex: (idx: number) => void;
  config: ScrollFlashcardConfig;
  stats: { learned: number; rev: number };
  struggledList: ReviewCard[];
  onRateCard: (cardIndex: number, rating: Rating, durationMs: number) => Promise<void>;
  onSwitchToClassic: () => void;
  onBackToSetup: () => void;
  onRelearnStruggled: () => void;
  onNextBatch: () => void;
}

export function FlashcardScrollMode({
  cards,
  currentIndex,
  setCurrentIndex,
  config,
  stats,
  struggledList,
  onRateCard,
  onSwitchToClassic,
  onBackToSetup,
  onRelearnStruggled,
  onNextBatch,
}: FlashcardScrollModeProps) {
  const containerBoxRef = useRef<HTMLDivElement | null>(null);
  const feedRef = useRef<HTMLDivElement | null>(null);
  const cardsRef = useRef<SessionReviewCard[]>(cards);
  const cardStartTimeRef = useRef<number>(Date.now());
  const isInitialMountRef = useRef(true);
  const lastTapRef = useRef<{ uid: string; time: number } | null>(null);
  const completionSoundPlayedRef = useRef(false);
  const burstIdRef = useRef(0);

  // Track unique card visits to randomize gradient every 3–5 different cards
  const visitedForThemeRef = useRef<Set<string>>(new Set());
  const cardsSinceShiftRef = useRef<number>(0);
  const nextShiftTargetRef = useRef<number>(randomShiftInterval());

  const [autoGradient, setAutoGradient] = useState<boolean>(loadAutoGradientPref);
  const [activeGradient, setActiveGradient] = useState<ScrollGradientTheme>(() =>
    loadInitialGradient(loadAutoGradientPref())
  );
  const [prevGradient, setPrevGradient] = useState<ScrollGradientTheme>(activeGradient);
  const [themeToast, setThemeToast] = useState<string | null>(null);

  const [showVibePicker, setShowVibePicker] = useState(false);
  const [speechRateIdx, setSpeechRateIdx] = useState(0);
  const [isMuted, setIsMuted] = useState(
    () => localStorage.getItem('mykaado_flashcard_muted') === 'true'
  );
  const [isAutoFlow, setIsAutoFlow] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeUid, setActiveUid] = useState<string>(() => cards[currentIndex]?.uid || cards[0]?.uid || '');
  const [revealedMap, setRevealedMap] = useState<Record<string, boolean>>({});
  const [hintedMap, setHintedMap] = useState<Record<string, boolean>>({});
  const [ratedMap, setRatedMap] = useState<Record<string, Rating>>({});
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [dailyXp, setDailyXp] = useState<number>(() => loadDailyXp());
  const [comboBanner, setComboBanner] = useState<string | null>(null);
  const [levelUpBanner, setLevelUpBanner] = useState<string | null>(null);
  const [xpPop, setXpPop] = useState<{ id: number; text: string } | null>(null);
  const [bursts, setBursts] = useState<FloatingBurst[]>([]);
  const [isRatingBusy, setIsRatingBusy] = useState(false);

  const speechRate = SPEED_OPTIONS[speechRateIdx];

  const applyGradient = useCallback((next: ScrollGradientTheme, showToast = false) => {
    setActiveGradient((current) => {
      setPrevGradient(current);
      return next;
    });
    if (showToast) {
      setThemeToast(next.name);
      setTimeout(() => {
        setThemeToast((cur) => (cur === next.name ? null : cur));
      }, 1600);
    }
  }, []);

  const rollRandomGradient = useCallback(
    (showToast = true) => {
      const next = pickRandomGradient(activeGradient.id);
      applyGradient(next, showToast);
      cardsSinceShiftRef.current = 0;
      nextShiftTargetRef.current = randomShiftInterval();
    },
    [activeGradient.id, applyGradient]
  );

  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  const speakWithIndicator = useCallback(
    (text: string) => {
      if (!text || isMuted) return;
      warmupSpeechEngine();
      setIsSpeaking(true);
      speakJapanese(text, {
        ignoreMute: true,
        rateMultiplier: speechRate,
        onEnd: () => setIsSpeaking(false),
        onError: () => setIsSpeaking(false),
      });
    },
    [isMuted, speechRate]
  );

  // Scroll to initial currentIndex when switching from Classic -> Scroll (or resetting deck)
  useEffect(() => {
    const container = feedRef.current;
    const targetCard = cards[currentIndex] || cards[0];
    if (!container || !targetCard) return;

    const targetEl = container.querySelector(`section[data-scroll-uid="${targetCard.uid}"]`);
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: 'auto' });
      setActiveUid(targetCard.uid);
    }
    completionSoundPlayedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length === 0 ? 0 : cards[0]?.uid]);

  // Observe visible snap section
  useEffect(() => {
    const container = feedRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            const uid = (entry.target as HTMLElement).dataset.scrollUid;
            if (uid) setActiveUid(uid);
          }
        }
      },
      { root: container, threshold: 0.6 }
    );

    const sections = container.querySelectorAll('section[data-scroll-uid]');
    sections.forEach((sec) => observer.observe(sec));

    return () => observer.disconnect();
  }, [cards]);

  const activeIndex = useMemo(() => {
    if (activeUid === '__complete__') return cards.length;
    const idx = cards.findIndex((c) => c.uid === activeUid);
    return idx >= 0 ? idx : 0;
  }, [cards, activeUid]);

  // Sync currentIndex back to parent, auto-shift gradient every 3-5 unique cards, handle audio & prefetch
  useEffect(() => {
    cardStartTimeRef.current = Date.now();
    setIsSpeaking(false);

    if (activeUid === '__complete__') {
      setCurrentIndex(cardsRef.current.length);
      setIsAutoFlow(false);
      if (!isMuted && !completionSoundPlayedRef.current) {
        completionSoundPlayedRef.current = true;
        playCompleteFanfare();
        triggerHaptic([15, 40, 20]);
      }
      return;
    }

    const idx = cardsRef.current.findIndex((c) => c.uid === activeUid);
    if (idx < 0) return;
    setCurrentIndex(idx);

    if (isInitialMountRef.current) {
      isInitialMountRef.current = false;
      visitedForThemeRef.current.add(activeUid);
    } else {
      if (!isMuted) {
        playSwipeTick();
        triggerHaptic(6);
      }

      // Auto-randomize gradient theme every 3–5 distinct cards visited
      if (!visitedForThemeRef.current.has(activeUid)) {
        visitedForThemeRef.current.add(activeUid);
        cardsSinceShiftRef.current += 1;
        if (autoGradient && cardsSinceShiftRef.current >= nextShiftTargetRef.current) {
          rollRandomGradient(true);
        }
      }
    }

    const activeItem = cardsRef.current[idx];
    const jpText = extractSpeechText(activeItem?.card);

    if (!isMuted && jpText) {
      if (config.studyMode === 'Standard' || config.studyMode === 'Audio') {
        speakWithIndicator(jpText);
      }
    }

    // Prefetch next 3 cards silently for 0ms audio response
    if (!isMuted) {
      const upcoming = cardsRef.current
        .slice(idx + 1, idx + 4)
        .map((item) => extractSpeechText(item.card))
        .filter(Boolean);
      if (upcoming.length > 0) {
        void prefetchJapaneseAudio(upcoming, { rateMultiplier: speechRate });
      }
    }
  }, [
    activeUid,
    autoGradient,
    config.studyMode,
    isMuted,
    rollRandomGradient,
    setCurrentIndex,
    speakWithIndicator,
    speechRate,
  ]);

  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  const scrollToIndex = useCallback((targetIdx: number) => {
    const container = feedRef.current;
    if (!container) return;
    const clamped = Math.max(0, Math.min(cardsRef.current.length, targetIdx));
    const targetUid =
      clamped === cardsRef.current.length ? '__complete__' : cardsRef.current[clamped]?.uid;
    if (!targetUid) return;
    const el = container.querySelector(`section[data-scroll-uid="${targetUid}"]`);
    el?.scrollIntoView({ behavior: 'smooth' });
  }, []);

  const revealCard = useCallback(
    (item: SessionReviewCard, forceOpen?: boolean) => {
      setRevealedMap((prev) => {
        const currentlyOpen = Boolean(prev[item.uid]);
        const nextOpen = forceOpen !== undefined ? forceOpen : !currentlyOpen;
        if (nextOpen && !currentlyOpen) {
          triggerHaptic(6);
          if (!isMuted) {
            playRevealPop();
            if (
              config.studyMode === 'Reverse' ||
              config.studyMode === 'Kanji' ||
              config.studyMode === 'Mix'
            ) {
              const jp = extractSpeechText(item.card);
              if (jp) speakWithIndicator(jp);
            }
          }
        }
        return { ...prev, [item.uid]: nextOpen };
      });
    },
    [config.studyMode, isMuted, speakWithIndicator]
  );

  // Hands-Free Auto-Reels loop: reveal after 2.2s -> scroll next after 2.3s
  useEffect(() => {
    if (!isAutoFlow || activeUid === '__complete__') return;
    const item = cardsRef.current[activeIndex];
    if (!item) return;

    const alreadyRevealed = Boolean(revealedMap[item.uid]);
    if (!alreadyRevealed) {
      const revealTimer = setTimeout(() => {
        revealCard(item, true);
      }, 2200);
      return () => clearTimeout(revealTimer);
    }

    const nextTimer = setTimeout(() => {
      scrollToIndex(activeIndex + 1);
    }, 2300);
    return () => clearTimeout(nextTimer);
  }, [isAutoFlow, activeIndex, activeUid, revealedMap, revealCard, scrollToIndex]);

  const spawnBurst = useCallback((clientX: number, clientY: number, label: string) => {
    const box = containerBoxRef.current?.getBoundingClientRect();
    const x = box ? Math.max(48, Math.min(box.width - 48, clientX - box.left)) : 200;
    const y = box ? Math.max(90, Math.min(box.height - 110, clientY - box.top)) : 320;
    const id = ++burstIdRef.current;
    const tilt = Math.round((Math.random() - 0.5) * 18);
    setBursts((prev) => [...prev, { id, x, y, label, tilt }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 680);
  }, []);

  const selectLockedGradient = (theme: ScrollGradientTheme) => {
    setAutoGradient(false);
    applyGradient(theme, false);
    setShowVibePicker(false);
    try {
      localStorage.setItem(AUTO_GRADIENT_STORAGE_KEY, 'false');
      localStorage.setItem(GRADIENT_STORAGE_KEY, theme.id);
    } catch {
      // Ignore
    }
  };

  const toggleAutoGradient = () => {
    setAutoGradient((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTO_GRADIENT_STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      if (next) {
        cardsSinceShiftRef.current = 0;
        nextShiftTargetRef.current = randomShiftInterval();
        rollRandomGradient(true);
      }
      return next;
    });
  };

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    localStorage.setItem('mykaado_flashcard_muted', String(next));
    window.dispatchEvent(new CustomEvent('flashcard-mute-toggle', { detail: { isMuted: next } }));
    if (next) {
      stopSpeaking();
      setIsSpeaking(false);
    }
  };

  const toggleAutoFlow = useCallback(() => {
    setIsAutoFlow((prev) => {
      const next = !prev;
      if (!isMuted) playAutoToggle(next);
      triggerHaptic(8);
      return next;
    });
  }, [isMuted]);

  const handleRate = useCallback(
    async (idx: number, rating: Rating, tapCoords?: { x: number; y: number }) => {
      const item = cardsRef.current[idx];
      if (!item || isRatingBusy) return;
      if (ratedMap[item.uid] !== undefined) {
        scrollToIndex(idx + 1);
        return;
      }

      setIsRatingBusy(true);
      const durationMs = Date.now() - cardStartTimeRef.current;
      const meta = getRatingMeta(rating);

      setRevealedMap((prev) => ({ ...prev, [item.uid]: true }));
      setRatedMap((prev) => ({ ...prev, [item.uid]: rating }));

      let nextCombo = combo;
      let earnedXp = meta.xp;

      if (rating === Rating.Easy || rating === Rating.Good) {
        nextCombo = combo + 1;
        setCombo(nextCombo);
        setMaxCombo((m) => Math.max(m, nextCombo));
        if (nextCombo >= 5 && nextCombo % 5 === 0) {
          earnedXp += 5;
          setComboBanner(`🔥 ${nextCombo}x Combo! +5 XP`);
          setTimeout(() => setComboBanner(null), 1600);
          if (!isMuted) playComboMilestone();
          triggerHaptic([12, 30, 18]);
        } else {
          if (!isMuted) playRateSfx(rating, nextCombo);
          triggerHaptic(10);
        }
      } else {
        setCombo(0);
        if (!isMuted) playRateSfx(rating, 0);
        triggerHaptic(8);
      }

      setDailyXp((prev) => {
        const nextXp = prev + earnedXp;
        saveDailyXp(nextXp);
        const prevLevel = Math.floor(prev / XP_PER_LEVEL) + 1;
        const nextLevel = Math.floor(nextXp / XP_PER_LEVEL) + 1;
        if (nextLevel > prevLevel) {
          const rank = getRankTitle(nextLevel);
          setLevelUpBanner(`🏆 LEVEL UP! Lv.${nextLevel} ${rank}`);
          setTimeout(() => setLevelUpBanner(null), 2600);
          if (!isMuted) playCompleteFanfare();
          triggerHaptic([18, 40, 24, 40, 28]);
        }
        return nextXp;
      });

      setXpPop({ id: Date.now(), text: `+${earnedXp} XP` });
      setTimeout(() => setXpPop(null), 900);

      if (tapCoords) {
        spawnBurst(tapCoords.x, tapCoords.y, `⚡ EASY +${earnedXp}`);
      } else if (rating === Rating.Easy && containerBoxRef.current) {
        const rect = containerBoxRef.current.getBoundingClientRect();
        spawnBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.45, `⚡ EASY +${earnedXp}`);
      }

      await onRateCard(idx, rating, durationMs);

      setTimeout(() => {
        setIsRatingBusy(false);
        scrollToIndex(idx + 1);
      }, 170);
    },
    [combo, isMuted, isRatingBusy, onRateCard, ratedMap, scrollToIndex, spawnBurst]
  );

  // Tap vs Double-Tap handler (instant single-tap reveal, double-tap = Easy at tap coords!)
  const handleCardSurfaceClick = (
    e: React.MouseEvent<HTMLDivElement>,
    item: SessionReviewCard,
    idx: number
  ) => {
    if (isAutoFlow) setIsAutoFlow(false);
    const now = Date.now();
    const prevTap = lastTapRef.current;
    const isDoubleTap = prevTap && prevTap.uid === item.uid && now - prevTap.time < 270;

    if (isDoubleTap) {
      lastTapRef.current = null;
      if (ratedMap[item.uid] === undefined) {
        void handleRate(idx, Rating.Easy, { x: e.clientX, y: e.clientY });
      } else {
        scrollToIndex(idx + 1);
      }
      return;
    }

    lastTapRef.current = { uid: item.uid, time: now };
    revealCard(item);
  };

  // Keyboard shortcuts for desktop comfort
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const item = cardsRef.current[activeIndex];

      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        scrollToIndex(activeIndex - 1);
      } else if (e.code === 'Space' && item) {
        e.preventDefault();
        revealCard(item);
      } else if ((e.key === 'r' || e.key === 'R') && item) {
        e.preventDefault();
        const jp = extractSpeechText(item.card);
        if (jp) speakWithIndicator(jp);
      } else if (e.key === 'a' || e.key === 'A') {
        e.preventDefault();
        toggleAutoFlow();
      } else if (e.key === 'g' || e.key === 'G') {
        e.preventDefault();
        rollRandomGradient(true);
      } else if (item && ratedMap[item.uid] === undefined) {
        if (e.key === '1') {
          e.preventDefault();
          void handleRate(activeIndex, Rating.Again);
        } else if (e.key === '2') {
          e.preventDefault();
          void handleRate(activeIndex, Rating.Hard);
        } else if (e.key === '3') {
          e.preventDefault();
          void handleRate(activeIndex, Rating.Good);
        } else if (e.key === '4') {
          e.preventDefault();
          void handleRate(activeIndex, Rating.Easy);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activeIndex,
    handleRate,
    ratedMap,
    revealCard,
    rollRandomGradient,
    scrollToIndex,
    speakWithIndicator,
    toggleAutoFlow,
  ]);

  const totalRated = Object.keys(ratedMap).length;
  const remainingCount = Math.max(0, cards.length - activeIndex);
  const newRemaining = Math.max(0, remainingCount - stats.rev);
  const progressPct =
    cards.length > 0 ? Math.min(100, Math.round(((activeIndex + 1) / cards.length) * 100)) : 100;

  const xpLevel = Math.floor(dailyXp / XP_PER_LEVEL) + 1;
  const xpInLevel = dailyXp % XP_PER_LEVEL;
  const xpPct = Math.round((xpInLevel / XP_PER_LEVEL) * 100);
  const rankTitle = getRankTitle(xpLevel);
  const comboBadge = getComboBadgeInfo(combo);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#09090b] text-zinc-100 flex justify-center overflow-hidden transition-all duration-700"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 42%, ${activeGradient.outerGlow}, transparent 62%)`,
      }}
    >
      {/* Desktop Left/Bottom Subtle Shortcut Guide */}
      <div className="hidden lg:flex fixed bottom-5 left-5 z-20 items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-pill border border-white/15 text-[11px] text-zinc-300">
        <span><kbd className="text-white font-bold">Space</kbd> Buka</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">1-4</kbd> Nilai</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">↑↓</kbd> Scroll</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">R</kbd> Suara</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">A</kbd> Auto</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">G</kbd> Tema</span>
      </div>

      {/* Centered TikTok-proportion container */}
      <div
        ref={containerBoxRef}
        className="relative w-full max-w-[480px] h-[100dvh] sm:border-x sm:border-white/15 bg-zinc-950 overflow-hidden shadow-2xl"
      >
        {/* Crossfading Gradient Backdrop Layers */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ backgroundImage: prevGradient.cardBackground }}
        />
        <div
          key={activeGradient.id}
          className="absolute inset-0 pointer-events-none animate-bg-crossfade"
          style={{ backgroundImage: activeGradient.cardBackground }}
        />

        {/* Drifting Liquid Caustic Light Blobs behind Glass Layers */}
        <div
          className="absolute -top-12 -left-16 w-72 h-72 rounded-full blur-[95px] opacity-65 pointer-events-none animate-liquid-drift transition-colors duration-700"
          style={{ backgroundColor: activeGradient.orbRgba }}
        />
        <div
          className="absolute bottom-12 -right-14 w-64 h-64 rounded-full blur-[95px] opacity-25 pointer-events-none animate-liquid-drift-reverse transition-colors duration-700"
          style={{ backgroundColor: activeGradient.secondarySwatch }}
        />

        {/* Top Progress Hairline */}
        <div className="absolute top-0 inset-x-0 h-[3px] bg-white/10 z-40">
          <div
            className="h-full transition-all duration-500"
            style={{ width: `${progressPct}%`, backgroundColor: activeGradient.swatch }}
          />
        </div>

        {/* Floating Double-Tap Coordinate Bursts */}
        {bursts.map((b) => (
          <div
            key={b.id}
            className="absolute z-50 pointer-events-none animate-fade-in-up"
            style={{
              left: b.x,
              top: b.y,
              transform: `translate(-50%, -50%) rotate(${b.tilt}deg)`,
            }}
          >
            <div className="px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 font-extrabold text-sm shadow-2xl border border-white/50 whitespace-nowrap">
              {b.label}
            </div>
          </div>
        ))}

        {/* Floating Top HUD */}
        <header className="absolute top-0 inset-x-0 z-30 px-3 pt-3 pb-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/70 via-black/25 to-transparent pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onBackToSetup();
              }}
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white hover:brightness-110 transition-all cursor-pointer"
              title="Kembali ke Setup"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            {/* Classic <-> Scroll View Mode Switcher */}
            <div className="flex items-center liquid-glass-pill border border-white/20 rounded-full p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  onSwitchToClassic();
                }}
                className="px-2.5 py-1 rounded-full text-zinc-200/80 hover:text-white transition-colors cursor-pointer inline-flex items-center gap-1"
                title="Pindah ke mode Klasik"
              >
                <Layers className="w-3 h-3" />
                Klasik
              </button>
              <span
                className="px-2.5 py-1 rounded-full text-zinc-950 inline-flex items-center gap-1 transition-colors duration-500 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]"
                style={{ backgroundColor: activeGradient.swatch }}
              >
                <Sparkles className="w-3 h-3" />
                Scroll
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto relative">
            {combo >= 2 && (
              <span
                className={`px-2.5 py-1 rounded-full border backdrop-blur-xl text-[11px] font-extrabold inline-flex items-center gap-1 animate-scale-in shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] ${comboBadge.styleClass}`}
              >
                <Flame className="w-3.5 h-3.5 fill-current" />
                {comboBadge.label}
              </span>
            )}

            <span className="px-2.5 py-1 rounded-full liquid-glass-pill border border-white/20 text-[11px] font-mono font-bold text-zinc-100">
              {Math.min(activeIndex + 1, cards.length)}/{cards.length}
            </span>

            {/* Gradient Theme Picker Button */}
            <button
              type="button"
              onClick={() => setShowVibePicker((v) => !v)}
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white hover:brightness-110 cursor-pointer relative"
              title={`Tema Gradient: ${activeGradient.name}`}
            >
              <Palette className="w-4 h-4 transition-colors duration-500" style={{ color: activeGradient.swatch }} />
              {autoGradient && (
                <span
                  className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-zinc-950"
                  style={{ backgroundColor: activeGradient.secondarySwatch }}
                />
              )}
            </button>

            <button
              type="button"
              onClick={toggleMute}
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white hover:brightness-110 cursor-pointer"
              title={isMuted ? 'Nyalakan suara' : 'Bisukan suara'}
            >
              {isMuted ? (
                <VolumeX className="w-4 h-4 text-rose-400" />
              ) : (
                <Volume2 className="w-4 h-4" />
              )}
            </button>

            {showVibePicker && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-11 w-64 p-3 rounded-3xl liquid-glass-card border border-white/20 bg-zinc-950/70 z-50 space-y-2.5 animate-scale-in"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-extrabold text-white">
                      {activeGradient.name}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {SCROLL_GRADIENT_DB.length} gradient tersedia
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => rollRandomGradient(true)}
                    className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-white inline-flex items-center gap-1 cursor-pointer"
                    title="Acak gradient sekarang (G)"
                  >
                    <Dices className="w-3.5 h-3.5" style={{ color: activeGradient.swatch }} />
                    Acak
                  </button>
                </div>

                {/* Auto Randomize Toggle */}
                <button
                  type="button"
                  onClick={toggleAutoGradient}
                  className="w-full px-2.5 py-2 rounded-xl bg-white/8 hover:bg-white/12 border border-white/10 flex items-center justify-between text-xs font-bold cursor-pointer"
                >
                  <span className="text-zinc-200">Auto-ubah tiap 3–5 kartu</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                      autoGradient
                        ? 'bg-emerald-400/25 text-emerald-300 border border-emerald-400/40'
                        : 'bg-white/10 text-zinc-400'
                    }`}
                  >
                    {autoGradient ? 'ON' : 'OFF'}
                  </span>
                </button>

                {/* 252 Gradient Swatches */}
                <div className="grid grid-cols-6 gap-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-0.5">
                  {SCROLL_GRADIENT_DB.map((g) => {
                    const isSelected = activeGradient.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => selectLockedGradient(g)}
                        title={g.name}
                        className={`h-8 rounded-lg border transition-transform hover:scale-105 cursor-pointer flex items-center justify-center relative ${
                          isSelected ? 'border-white ring-1 ring-white/60 scale-105' : 'border-white/15'
                        }`}
                        style={{ backgroundImage: g.cardBackground }}
                      >
                        <span
                          className="w-2 h-2 rounded-full shadow"
                          style={{ backgroundColor: g.swatch }}
                        />
                        {isSelected && (
                          <Check className="w-2.5 h-2.5 text-white absolute right-0.5 bottom-0.5 drop-shadow" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Sub-bar: Live FSRS counters + Level & XP Progress Pill */}
        <div className="absolute top-14 inset-x-3 z-20 flex items-center justify-between gap-2 pointer-events-none">
          <div className="flex items-center gap-1.5 text-[10px] font-bold">
            <span className="px-2 py-0.5 rounded-full liquid-glass-pill border border-white/15 text-emerald-300">
              New {newRemaining}
            </span>
            <span className="px-2 py-0.5 rounded-full liquid-glass-pill border border-white/15 text-amber-300">
              Learn {stats.learned}
            </span>
            <span className="px-2 py-0.5 rounded-full liquid-glass-pill border border-white/15 text-rose-300">
              Rev {stats.rev}
            </span>
          </div>

          <div
            className="relative overflow-hidden px-2.5 py-0.5 rounded-full liquid-glass-pill border border-white/20 text-[10px] font-extrabold text-zinc-100 flex items-center gap-1.5"
            title={`Lv.${xpLevel} ${rankTitle} · ${xpInLevel}/${XP_PER_LEVEL} XP menuju Lv.${xpLevel + 1} (Total hari ini: ${dailyXp} XP)`}
          >
            <div
              className="absolute inset-y-0 left-0 opacity-30 transition-all duration-500"
              style={{ width: `${xpPct}%`, backgroundColor: activeGradient.swatch }}
            />
            <Zap className="w-3 h-3 relative z-10 transition-colors duration-500" style={{ color: activeGradient.swatch }} />
            <span className="relative z-10">
              Lv.{xpLevel} {rankTitle} · {xpInLevel}/{XP_PER_LEVEL}
            </span>
          </div>
        </div>

        {/* Subtle Auto-Shift Gradient Toast */}
        {themeToast && (
          <div className="absolute top-21 left-3 z-30 px-2.5 py-1 rounded-full liquid-glass-pill border border-white/20 text-[10px] font-bold text-zinc-100 inline-flex items-center gap-1.5 animate-fade-in-up pointer-events-none">
            <span
              className="w-2 h-2 rounded-full"
              style={{ backgroundColor: activeGradient.swatch }}
            />
            {themeToast}
          </div>
        )}

        {/* Floating XP Pop (centered safely away from right rail) */}
        {xpPop && (
          <div
            key={xpPop.id}
            className="absolute top-21 left-1/2 -translate-x-1/2 z-40 px-3 py-0.5 rounded-full liquid-glass-pill border border-emerald-400/45 text-emerald-300 text-[11px] font-extrabold animate-fade-in-up pointer-events-none"
          >
            {xpPop.text}
          </div>
        )}

        {/* Floating Combo Celebration Banner */}
        {comboBanner && (
          <div className="absolute top-24 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full bg-amber-400 text-zinc-950 text-xs font-extrabold shadow-xl animate-scale-in pointer-events-none">
            {comboBanner}
          </div>
        )}

        {/* Level Up Celebration Banner when XP hits full 200 */}
        {levelUpBanner && (
          <div
            className="absolute top-32 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full text-zinc-950 text-xs font-extrabold shadow-2xl animate-scale-in pointer-events-none whitespace-nowrap border border-white/40"
            style={{ backgroundColor: activeGradient.swatch }}
          >
            {levelUpBanner}
          </div>
        )}

        {/* Vertical Snap Feed */}
        <div
          ref={feedRef}
          onClick={() => showVibePicker && setShowVibePicker(false)}
          className="relative z-10 h-full w-full overflow-y-scroll snap-y snap-mandatory hide-scrollbar"
        >
          {cards.map((item, idx) => {
            const card = item.card as any;
            const isRevealed = Boolean(revealedMap[item.uid]);
            const isHinted = Boolean(hintedMap[item.uid]);
            const rated = ratedMap[item.uid];
            const isActiveCard = item.uid === activeUid;
            const isBunpou = 'formula_template' in card || 'formula' in card;
            const isKanjiData = 'onyomi' in card;
            const data4 = ('data4' in card ? card.data4 : 'notes' in card ? card.notes : null) as
              | string
              | null
              | undefined;
            const jpSpeech = extractSpeechText(card);
            const mode = config.studyMode;
            const hintPreview = buildHintText(card, mode);
            const wordTypeBadge =
              card.type && card.type !== 'kotoba' && card.type !== 'custom' && card.type !== 'bunpou_example'
                ? card.type
                : null;

            return (
              <section
                key={item.uid}
                data-scroll-uid={item.uid}
                className="h-[100dvh] w-full snap-start snap-always relative flex flex-col justify-between select-none overflow-hidden"
              >
                {/* Ambient Glowing Orb */}
                <div
                  className={`absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-80 h-80 rounded-full blur-[105px] pointer-events-none transition-all duration-700 ${
                    isActiveCard ? 'scale-105 opacity-100' : 'scale-90 opacity-60'
                  }`}
                  style={{ backgroundColor: activeGradient.orbRgba }}
                />

                {/* Tappable Card Body */}
                <div
                  onClick={(e) => handleCardSurfaceClick(e, item, idx)}
                  className="flex-1 flex flex-col px-5 pr-20 pt-22 pb-3 cursor-pointer relative z-10 overflow-y-auto hide-scrollbar"
                >
                  <div className={`my-auto w-full ${isActiveCard ? 'animate-fade-in-up' : ''}`}>
                    {/* Card Meta Badges */}
                    <div className="flex flex-wrap items-center gap-1.5 mb-5">
                      {!config.hideLabel && card.chapter && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-zinc-200 border border-white/15">
                          {card.chapter}
                        </span>
                      )}
                      {!config.hideLabel && card.level && card.level !== '-' && (
                        <span
                          className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-colors duration-500"
                          style={{
                            backgroundColor: activeGradient.accentPillBg,
                            borderColor: activeGradient.accentPillBorder,
                            color: activeGradient.accentTextStyle,
                          }}
                        >
                          {card.level}
                        </span>
                      )}
                      {!config.hideLabel && wordTypeBadge && (
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 text-zinc-300 border border-white/10">
                          {wordTypeBadge}
                        </span>
                      )}
                      {isActiveCard && isSpeaking && (
                        <span
                          className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 inline-flex items-center gap-1 text-[10px] font-bold"
                          style={{ color: activeGradient.swatch }}
                        >
                          <span className="w-1 h-2.5 rounded-full bg-current animate-pulse" />
                          <span className="w-1 h-3.5 rounded-full bg-current animate-pulse [animation-delay:120ms]" />
                          <span className="w-1 h-2 rounded-full bg-current animate-pulse [animation-delay:240ms]" />
                        </span>
                      )}
                      {rated !== undefined && (
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${getRatingMeta(rated).badgeClass}`}
                        >
                          {getRatingMeta(rated).text}
                        </span>
                      )}
                    </div>

                    {/* === CONTENT BY STUDY MODE === */}
                    {isBunpou ? (
                      <ScrollBunpouBody
                        card={card}
                        mode={mode}
                        isRevealed={isRevealed}
                        theme={activeGradient}
                      />
                    ) : (
                      <ScrollVocabBody
                        card={card}
                        mode={mode}
                        isKanjiData={isKanjiData}
                        data4={data4}
                        isRevealed={isRevealed}
                        isHinted={isHinted}
                        hintPreview={hintPreview}
                        onPeekHint={() => {
                          setHintedMap((prev) => ({ ...prev, [item.uid]: true }));
                          if (!isMuted) playHintTick();
                          triggerHaptic(5);
                        }}
                        onSpeakJapanese={() => {
                          if (jpSpeech) speakWithIndicator(jpSpeech);
                        }}
                        theme={activeGradient}
                      />
                    )}
                  </div>
                </div>

                {/* Right-Side TikTok Labeled Action Rail */}
                <div
                  className="absolute right-2.5 bottom-24 flex flex-col items-center gap-3 z-20"
                  onClick={(e) => e.stopPropagation()}
                >
                  <RailButton
                    onClick={() => {
                      if (jpSpeech) speakWithIndicator(jpSpeech);
                    }}
                    title="Putar ulang audio (R)"
                    label="Suara"
                    active={isActiveCard && isSpeaking}
                    activeStyle={{ borderColor: activeGradient.swatch, color: activeGradient.swatch }}
                  >
                    <Volume2 className="w-5 h-5" />
                  </RailButton>

                  <RailButton
                    onClick={() => setSpeechRateIdx((i) => (i + 1) % SPEED_OPTIONS.length)}
                    title="Ubah kecepatan audio"
                    label="Tempo"
                  >
                    <span className="text-[11px] font-extrabold">{speechRate}x</span>
                  </RailButton>

                  <RailButton
                    onClick={() => revealCard(item)}
                    title="Buka / sembunyikan jawaban (Space)"
                    label={isRevealed ? 'Tutup' : 'Intip'}
                    active={isRevealed}
                    activeStyle={
                      isRevealed
                        ? {
                            backgroundColor: activeGradient.accentPillBg,
                            borderColor: activeGradient.accentPillBorder,
                            color: activeGradient.accentTextStyle,
                          }
                        : undefined
                    }
                  >
                    {isRevealed ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </RailButton>

                  <RailButton
                    onClick={toggleAutoFlow}
                    title="Mode Reels Otomatis (A)"
                    label="Auto"
                    active={isAutoFlow}
                    activeClass="bg-amber-400/25 border-amber-400 text-amber-300"
                  >
                    {isAutoFlow ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current" />
                    )}
                  </RailButton>

                  <RailButton
                    onClick={() => void handleRate(idx, Rating.Easy)}
                    title="Langsung Easy & lanjut (4 / Double-tap)"
                    label="Easy"
                    activeClass="bg-emerald-400/20 border-emerald-400/40 text-emerald-300"
                    active
                  >
                    <Zap className="w-5 h-5" />
                  </RailButton>

                  <RailButton
                    onClick={() => scrollToIndex(idx + 1)}
                    title="Kartu berikutnya (↓)"
                    label="Next"
                  >
                    <ChevronDown className="w-5 h-5" />
                  </RailButton>
                </div>

                {/* Bottom FSRS Rating Bar */}
                <div
                  className="relative z-20 px-3 pb-[calc(0.85rem+env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent"
                  onClick={(e) => e.stopPropagation()}
                >
                  {isAutoFlow && (
                    <div className="mb-2 flex items-center justify-center gap-1.5 text-[10px] font-bold text-amber-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-300 animate-ping" />
                      Auto-Reels aktif · Tap layar untuk jeda
                    </div>
                  )}

                  {!isRevealed ? (
                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={() => revealCard(item, true)}
                        className="w-full py-3 rounded-2xl liquid-glass-pill border border-white/20 text-xs font-bold tracking-wider uppercase text-zinc-100 flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        Tap untuk buka arti · Double-tap = Easy
                      </button>
                      <div className="flex items-center justify-center gap-1 text-[10px] text-zinc-400/80">
                        <ChevronDown className="w-3 h-3 animate-bounce" />
                        <span>Geser ke atas untuk kartu berikutnya</span>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-4 gap-2 animate-fade-in-up">
                      <button
                        type="button"
                        onClick={() => void handleRate(idx, Rating.Again)}
                        style={{
                          backgroundImage:
                            'linear-gradient(155deg, rgba(244,63,94,0.34) 0%, rgba(244,63,94,0.14) 100%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.34), 0 8px 20px -6px rgba(244,63,94,0.35)',
                        }}
                        className="py-2.5 rounded-2xl backdrop-blur-xl border border-rose-300/35 text-rose-100 font-extrabold text-xs hover:brightness-115 active:scale-95 transition-all cursor-pointer"
                      >
                        AGAIN
                        <span className="block text-[10px] font-semibold opacity-80">3x</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRate(idx, Rating.Hard)}
                        style={{
                          backgroundImage:
                            'linear-gradient(155deg, rgba(245,158,11,0.34) 0%, rgba(245,158,11,0.14) 100%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.34), 0 8px 20px -6px rgba(245,158,11,0.35)',
                        }}
                        className="py-2.5 rounded-2xl backdrop-blur-xl border border-amber-300/35 text-amber-100 font-extrabold text-xs hover:brightness-115 active:scale-95 transition-all cursor-pointer"
                      >
                        HARD
                        <span className="block text-[10px] font-semibold opacity-80">2x</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRate(idx, Rating.Good)}
                        style={{
                          backgroundImage:
                            'linear-gradient(155deg, rgba(56,189,248,0.34) 0%, rgba(56,189,248,0.14) 100%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.34), 0 8px 20px -6px rgba(56,189,248,0.35)',
                        }}
                        className="py-2.5 rounded-2xl backdrop-blur-xl border border-sky-300/35 text-sky-100 font-extrabold text-xs hover:brightness-115 active:scale-95 transition-all cursor-pointer"
                      >
                        GOOD
                        <span className="block text-[10px] font-semibold opacity-80">1x</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRate(idx, Rating.Easy)}
                        style={{
                          backgroundImage:
                            'linear-gradient(155deg, rgba(16,185,129,0.40) 0%, rgba(16,185,129,0.16) 100%)',
                          boxShadow:
                            'inset 0 1px 0 rgba(255,255,255,0.38), 0 8px 20px -6px rgba(16,185,129,0.40)',
                        }}
                        className="py-2.5 rounded-2xl backdrop-blur-xl border border-emerald-300/45 text-emerald-50 font-extrabold text-xs hover:brightness-115 active:scale-95 transition-all cursor-pointer"
                      >
                        EASY
                        <span className="block text-[10px] font-semibold opacity-80">✓</span>
                      </button>
                    </div>
                  )}
                </div>
              </section>
            );
          })}

          {/* End-of-Feed Session Complete Snap Card */}
          <section
            data-scroll-uid="__complete__"
            className="h-[100dvh] w-full snap-start snap-always relative flex flex-col justify-center items-center px-6 text-center"
          >
            <div className="w-16 h-16 rounded-full liquid-glass-droplet border border-white/25 flex items-center justify-center mb-4">
              <Sparkles className="w-8 h-8" style={{ color: activeGradient.swatch }} />
            </div>
            <p
              className="text-xs font-bold uppercase tracking-widest mb-1"
              style={{ color: activeGradient.accentTextStyle }}
            >
              Sesi Scroll Selesai · Lv.{xpLevel} {rankTitle}
            </p>
            <h2 className="text-3xl font-extrabold text-white mb-2">Otsukaresama! 🎉</h2>
            <p className="text-sm text-zinc-300/80 max-w-xs mb-6">
              Kamu baru saja mereview {totalRated} kartu dengan rekor combo {maxCombo}x.
            </p>

            <div className="grid grid-cols-3 gap-2.5 w-full max-w-xs mb-6">
              <div className="p-3 rounded-2xl liquid-glass-card border border-white/15">
                <div className="text-xl font-extrabold text-white">{totalRated}</div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-300/80">Dinilai</div>
              </div>
              <div className="p-3 rounded-2xl liquid-glass-card border border-white/15">
                <div className="text-xl font-extrabold text-amber-300">{maxCombo}x</div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-300/80">Combo</div>
              </div>
              <div className="p-3 rounded-2xl liquid-glass-card border border-white/15">
                <div className="text-xl font-extrabold" style={{ color: activeGradient.swatch }}>
                  {dailyXp}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-300/80">XP Hari Ini</div>
              </div>
            </div>

            <div className="w-full max-w-xs space-y-2.5">
              {struggledList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRevealedMap({});
                    setHintedMap({});
                    setRatedMap({});
                    setCombo(0);
                    onRelearnStruggled();
                  }}
                  className="w-full py-3.5 rounded-2xl font-extrabold text-sm text-zinc-950 flex items-center justify-center gap-2 cursor-pointer active:scale-98 transition-transform"
                  style={{ backgroundColor: activeGradient.swatch }}
                >
                  <RotateCcw className="w-4 h-4" />
                  Ulangi {struggledList.length} Kartu Sulit (2x)
                </button>
              )}

              {config.isBatchEnabled && config.batchSize && config.batchSize > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRevealedMap({});
                    setHintedMap({});
                    setRatedMap({});
                    setCombo(0);
                    onNextBatch();
                  }}
                  className="w-full py-3.5 rounded-2xl font-extrabold text-sm bg-white/15 hover:bg-white/20 text-white border border-white/20 cursor-pointer"
                >
                  Batch Berikutnya 🎲
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  onBackToSetup();
                }}
                className="w-full py-3 rounded-2xl font-bold text-sm bg-white/8 hover:bg-white/15 text-zinc-300 border border-white/10 cursor-pointer"
              >
                Kembali ke Setup
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function RailButton({
  children,
  label,
  title,
  onClick,
  active,
  activeClass,
  activeStyle,
}: {
  children: React.ReactNode;
  label: string;
  title: string;
  onClick: () => void;
  active?: boolean;
  activeClass?: string;
  activeStyle?: React.CSSProperties;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="flex flex-col items-center gap-1 group cursor-pointer"
    >
      <span
        style={active ? activeStyle : undefined}
        className={`w-10 h-10 rounded-full liquid-glass-droplet border flex items-center justify-center group-active:scale-90 transition-all ${
          active && activeClass
            ? activeClass
            : 'border-white/20 text-white group-hover:brightness-115'
        }`}
      >
        {children}
      </span>
      <span className="text-[10px] font-bold text-zinc-300/90 leading-none">{label}</span>
    </button>
  );
}

function LiquidRevealCard({
  children,
  theme,
  onClick,
  title,
  className = '',
}: {
  children: React.ReactNode;
  theme: ScrollGradientTheme;
  onClick?: (e: React.MouseEvent<HTMLDivElement>) => void;
  title?: string;
  className?: string;
}) {
  return (
    <div
      onClick={onClick}
      title={title}
      style={{ borderColor: theme.revealBoxBorder }}
      className={`relative overflow-hidden p-4 rounded-3xl border liquid-glass-card animate-fade-in-up transition-transform active:scale-[0.985] ${className}`}
    >
      {/* Top specular meniscus highlight */}
      <div
        className="pointer-events-none absolute inset-x-4 top-0 h-[1px] opacity-80"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.65) 50%, transparent 100%)',
        }}
      />
      {/* One-shot diagonal glass sheen sweep */}
      <div
        className="pointer-events-none absolute inset-y-0 w-1/2 animate-glass-sheen"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.22) 50%, transparent 100%)',
        }}
      />
      <div className="relative z-10 space-y-2">{children}</div>
    </div>
  );
}

function ScrollVocabBody({
  card,
  mode,
  isKanjiData,
  data4,
  isRevealed,
  isHinted,
  hintPreview,
  onPeekHint,
  onSpeakJapanese,
  theme,
}: {
  card: any;
  mode: string;
  isKanjiData: boolean;
  data4: string | null | undefined;
  isRevealed: boolean;
  isHinted: boolean;
  hintPreview: string | null;
  onPeekHint: () => void;
  onSpeakJapanese: () => void;
  theme: ScrollGradientTheme;
}) {
  const meaningText = card.meaning || '';
  const jpText =
    (card.kanji && card.kanji.trim()) || ('kana' in card && card.kana ? card.kana.trim() : '');
  const rawSubJp = isKanjiData ? card.onyomi : 'kana' in card ? card.kana : '';
  const subJp = rawSubJp && rawSubJp.trim() !== jpText.trim() ? rawSubJp.trim() : '';
  const isBunpouExample = card.type === 'bunpou_example';

  if (mode === 'Reverse') {
    return (
      <div className="space-y-5">
        <p className={`${getMeaningSizeClass(meaningText)} font-bold text-white break-words`}>
          {meaningText}
        </p>
        {!isBunpouExample && data4 && data4.trim() && (
          <p className="text-xs text-zinc-300 bg-white/8 border border-white/10 px-3 py-2 rounded-xl leading-relaxed">
            {data4}
          </p>
        )}

        {!isRevealed ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="text-xs text-zinc-300/80 flex items-center gap-1.5">
              <Eye className="w-3.5 h-3.5" />
              Tap untuk lihat bahasa Jepangnya
            </span>
            {hintPreview && !isHinted && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onPeekHint();
                }}
                className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <Lightbulb className="w-3 h-3 text-amber-300" />
                Hint
              </button>
            )}
            {isHinted && hintPreview && (
              <span
                className="px-2.5 py-0.5 rounded-full text-xs font-bold jp-text bg-white/10 border border-white/15"
                style={{ color: theme.accentTextStyle }}
              >
                {hintPreview}
              </span>
            )}
          </div>
        ) : (
          <LiquidRevealCard
            theme={theme}
            onClick={(e) => {
              e.stopPropagation();
              onSpeakJapanese();
            }}
            title="Tap untuk putar audio"
          >
            <p className={`${getJpSizeClass(jpText)} jp-text text-white break-words`}>
              {renderKanjiWithFadedKana(jpText)}
            </p>
            {subJp && (
              <p
                className={`jp-text ${getSubJpSizeClass(subJp)} font-medium break-words`}
                style={{ color: theme.accentTextStyle }}
              >
                {subJp}
              </p>
            )}
            {isBunpouExample && data4 && data4.trim() && (
              <p className="text-xs text-zinc-200/90 bg-black/25 border border-white/10 px-3 py-2 rounded-xl leading-relaxed">
                {data4}
              </p>
            )}
          </LiquidRevealCard>
        )}
      </div>
    );
  }

  if (mode === 'Audio') {
    return (
      <div className="space-y-5">
        {!isRevealed ? (
          <div className="py-6 flex flex-col items-start gap-3">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onSpeakJapanese();
              }}
              className="w-20 h-20 rounded-full bg-white/10 border border-white/20 flex items-center justify-center animate-pulse hover:bg-white/15 cursor-pointer"
            >
              <Volume2 className="w-9 h-9" style={{ color: theme.accentTextStyle }} />
            </button>
            <p className="text-sm font-semibold text-zinc-300">
              Dengarkan audio, lalu tap untuk buka kartu
            </p>
          </div>
        ) : (
          <LiquidRevealCard
            theme={theme}
            onClick={(e) => {
              e.stopPropagation();
              onSpeakJapanese();
            }}
          >
            <p className={`${getJpSizeClass(jpText)} jp-text text-white break-words`}>
              {renderKanjiWithFadedKana(jpText)}
            </p>
            {subJp && (
              <p
                className={`jp-text ${getSubJpSizeClass(subJp)} break-words`}
                style={{ color: theme.accentTextStyle }}
              >
                {subJp}
              </p>
            )}
            <p className={`${getMeaningSizeClass(meaningText)} font-bold text-zinc-100 break-words pt-1`}>
              {meaningText}
            </p>
            {data4 && data4.trim() && (
              <p className="text-xs text-zinc-200/90 bg-black/25 border border-white/10 px-3 py-2 rounded-xl leading-relaxed">
                {data4}
              </p>
            )}
          </LiquidRevealCard>
        )}
      </div>
    );
  }

  // Standard, Kanji, Mix
  const showFrontSubKana = mode === 'Standard' && Boolean(subJp);
  return (
    <div className="space-y-5">
      <div
        onClick={(e) => {
          if (isRevealed) {
            e.stopPropagation();
            onSpeakJapanese();
          }
        }}
      >
        <p className={`${getJpSizeClass(jpText)} jp-text text-white break-words`}>
          {renderKanjiWithFadedKana(jpText)}
        </p>
        {showFrontSubKana && (
          <p className={`jp-text ${getSubJpSizeClass(subJp)} text-zinc-300/80 mt-2 break-words`}>
            {subJp}
          </p>
        )}
      </div>

      {!isRevealed ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-zinc-300/80 flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" />
            Tap layar untuk intip arti{mode === 'Kanji' || mode === 'Mix' ? ' & cara baca' : ''}
          </span>
          {hintPreview && !isHinted && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onPeekHint();
              }}
              className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
            >
              <Lightbulb className="w-3 h-3 text-amber-300" />
              Hint
            </button>
          )}
          {isHinted && hintPreview && (
            <span
              className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-white/10 border border-white/15"
              style={{ color: theme.accentTextStyle }}
            >
              {hintPreview}
            </span>
          )}
        </div>
      ) : (
        <LiquidRevealCard
          theme={theme}
          onClick={(e) => {
            e.stopPropagation();
            onSpeakJapanese();
          }}
        >
          {(mode === 'Kanji' || mode === 'Mix') && subJp && (
            <p
              className={`jp-text ${getSubJpSizeClass(subJp)} font-medium break-words`}
              style={{ color: theme.accentTextStyle }}
            >
              {subJp}
            </p>
          )}
          <p className={`${getMeaningSizeClass(meaningText)} font-bold text-white break-words`}>
            {meaningText}
          </p>
          {'romaji' in card && card.romaji && mode === 'Standard' && (
            <p className="text-xs font-mono text-zinc-300/80">{card.romaji}</p>
          )}
          {data4 && data4.trim() && (
            <p className="text-xs text-zinc-200/90 bg-black/25 border border-white/10 px-3 py-2 rounded-xl leading-relaxed">
              {data4}
            </p>
          )}
        </LiquidRevealCard>
      )}
    </div>
  );
}

function ScrollBunpouBody({
  card,
  mode,
  isRevealed,
  theme,
}: {
  card: any;
  mode: string;
  isRevealed: boolean;
  theme: ScrollGradientTheme;
}) {
  const formulaText = card.formula_template || card.formula;
  const notesText = card.ui_notes || card.explanation;

  return (
    <div className="space-y-4">
      {mode === 'Reverse' ? (
        <>
          <p className="text-2xl font-bold text-white leading-snug">{card.meaning}</p>
          {!isRevealed ? (
            <p className="text-xs text-zinc-300/80 flex items-center gap-1.5 pt-2">
              <Eye className="w-3.5 h-3.5" />
              Tap untuk lihat pola bunpou &amp; contoh
            </p>
          ) : (
            <LiquidRevealCard theme={theme}>
              <p
                className="jp-text text-3xl font-bold"
                style={{ color: theme.accentTextStyle }}
              >
                {renderKanjiWithFadedKana(card.title)}
              </p>
              {formulaText && (
                <p className="font-mono text-sm bg-black/30 px-3 py-2 rounded-xl border border-white/15 text-zinc-100">
                  {formulaText}
                </p>
              )}
              {notesText && (
                <p className="text-xs text-zinc-300 italic border-l-2 border-white/30 pl-3">
                  {notesText}
                </p>
              )}
              {Array.isArray(card.examples) && card.examples.length > 0 && (
                <div className="space-y-2 pt-1">
                  {card.examples.slice(0, 3).map((ex: any, i: number) => (
                    <div key={i} className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-xs">
                      <p className="jp-text text-sm text-white mb-0.5">{ex.jp}</p>
                      <p className="text-zinc-400">{ex.id}</p>
                    </div>
                  ))}
                </div>
              )}
            </LiquidRevealCard>
          )}
        </>
      ) : (
        <>
          <p className="jp-text text-3xl sm:text-4xl font-bold text-white leading-snug">
            {renderKanjiWithFadedKana(card.title)}
          </p>
          {formulaText && (
            <p className="font-mono text-sm bg-white/10 px-3 py-2 rounded-xl border border-white/15 text-zinc-100">
              {formulaText}
            </p>
          )}
          {!isRevealed ? (
            <p className="text-xs text-zinc-300/80 flex items-center gap-1.5 pt-2">
              <Eye className="w-3.5 h-3.5" />
              Tap untuk lihat arti &amp; contoh kalimat
            </p>
          ) : (
            <LiquidRevealCard theme={theme}>
              <p className="text-lg font-bold text-white">{card.meaning}</p>
              {notesText && (
                <p className="text-xs text-zinc-300 italic border-l-2 border-white/30 pl-3">
                  {notesText}
                </p>
              )}
              {Array.isArray(card.examples) && card.examples.length > 0 && (
                <div className="space-y-2 pt-1">
                  {card.examples.slice(0, 3).map((ex: any, i: number) => (
                    <div key={i} className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-xs">
                      <p className="jp-text text-sm text-white mb-0.5">{ex.jp}</p>
                      <p className="text-zinc-400">{ex.id}</p>
                    </div>
                  ))}
                </div>
              )}
            </LiquidRevealCard>
          )}
        </>
      )}
    </div>
  );
}
