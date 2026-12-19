import React, { useState, useEffect, useRef, useCallback, useMemo, memo } from 'react';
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
  Lock,
  Palette,
  PanelRightClose,
  PanelRightOpen,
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
  playLockedBump,
  playRadialOpen,
  playRadialTick,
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
  isRequeue?: boolean;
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
const RAIL_HIDDEN_STORAGE_KEY = 'mykaado_scroll_rail_hidden_v1';
const XP_PER_LEVEL = 200;
const SPEED_OPTIONS = [1.0, 1.2, 0.8] as const;
const RENDER_WINDOW_RADIUS = 2; // Mount only 5 active cards around viewport regardless of 990+ deck size
const HOLD_OPEN_MS = 130;
const PILL_HOLD_OPEN_MS = 50;
const HOLD_MOVE_CANCEL_PX = 12;
const RADIAL_DEADZONE_PX = 24;
const RADIAL_ORBIT_PX = 39;
const RADIAL_RING_RADIUS_PX = 75;

type RadialDirection = 'up' | 'right' | 'down' | 'left';

interface RadialOptionConfig {
  dir: RadialDirection;
  rating: Rating;
  label: string;
  shortSub: string;
  detail: string;
  color: string;
  bgActive: string;
  angleDeg: number;
  offsetX: number;
  offsetY: number;
}

const RADIAL_OPTIONS: RadialOptionConfig[] = [
  {
    dir: 'up',
    rating: Rating.Again,
    label: 'Again',
    shortSub: '3x',
    detail: 'Ulang 3x',
    color: '#fb7185',
    bgActive: '#f43f5e',
    angleDeg: -135,
    offsetX: 0,
    offsetY: -RADIAL_RING_RADIUS_PX,
  },
  {
    dir: 'right',
    rating: Rating.Easy,
    label: 'Easy',
    shortSub: '✓',
    detail: '0x · Lewat',
    color: '#34d399',
    bgActive: '#10b981',
    angleDeg: -45,
    offsetX: RADIAL_RING_RADIUS_PX,
    offsetY: 0,
  },
  {
    dir: 'down',
    rating: Rating.Good,
    label: 'Good',
    shortSub: '1x',
    detail: 'Ulang 1x',
    color: '#38bdf8',
    bgActive: '#0ea5e9',
    angleDeg: 45,
    offsetX: 0,
    offsetY: RADIAL_RING_RADIUS_PX,
  },
  {
    dir: 'left',
    rating: Rating.Hard,
    label: 'Hard',
    shortSub: '2x',
    detail: 'Ulang 2x',
    color: '#fbbf24',
    bgActive: '#f59e0b',
    angleDeg: 135,
    offsetX: -RADIAL_RING_RADIUS_PX,
    offsetY: 0,
  },
];

function getRadialOption(dir: RadialDirection | null): RadialOptionConfig | null {
  if (!dir) return null;
  return RADIAL_OPTIONS.find((o) => o.dir === dir) ?? null;
}

function resolveRadialDirection(dx: number, dy: number): RadialDirection | null {
  const dist = Math.hypot(dx, dy);
  if (dist < RADIAL_DEADZONE_PX) return null;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'right' : 'left';
  }
  return dy < 0 ? 'up' : 'down';
}

function loadRailHiddenPref(): boolean {
  try {
    return localStorage.getItem(RAIL_HIDDEN_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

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

function getJpSizeClass(text: string | undefined | null, expanded = false) {
  if (!text) return expanded ? 'text-5xl sm:text-6xl leading-tight' : 'text-4xl sm:text-5xl leading-tight';
  const len = Array.from(text.trim()).length;
  if (expanded) {
    if (len > 30) return 'text-lg sm:text-xl leading-relaxed';
    if (len > 18) return 'text-xl sm:text-2xl leading-relaxed';
    if (len > 11) return 'text-2xl sm:text-3xl leading-snug';
    if (len > 7) return 'text-3xl sm:text-4xl leading-snug';
    if (len > 4) return 'text-4xl sm:text-5xl leading-snug';
    return 'text-5xl sm:text-6xl leading-tight';
  }
  if (len > 30) return 'text-base sm:text-lg leading-relaxed';
  if (len > 18) return 'text-lg sm:text-xl leading-relaxed';
  if (len > 11) return 'text-xl sm:text-2xl leading-snug';
  if (len > 7) return 'text-2xl sm:text-3xl leading-snug';
  if (len > 4) return 'text-3xl sm:text-4xl leading-snug';
  return 'text-4xl sm:text-5xl leading-tight';
}

function getSubJpSizeClass(text: string | undefined | null, expanded = false) {
  if (!text) return expanded ? 'text-lg sm:text-xl' : 'text-base';
  const len = Array.from(text.trim()).length;
  if (expanded) {
    if (len > 18) return 'text-sm sm:text-base leading-relaxed';
    if (len > 10) return 'text-base sm:text-lg leading-snug';
    return 'text-lg sm:text-xl leading-snug';
  }
  if (len > 18) return 'text-xs sm:text-sm leading-relaxed';
  if (len > 10) return 'text-sm sm:text-base leading-snug';
  return 'text-base sm:text-lg leading-snug';
}

function getMeaningSizeClass(text: string | undefined | null, expanded = false) {
  if (!text) return expanded ? 'text-3xl sm:text-4xl leading-snug' : 'text-2xl sm:text-3xl leading-snug';
  const len = text.trim().length;
  if (expanded) {
    if (len > 90) return 'text-sm sm:text-base leading-relaxed';
    if (len > 50) return 'text-base sm:text-lg leading-relaxed';
    if (len > 28) return 'text-lg sm:text-xl leading-snug';
    if (len > 14) return 'text-2xl sm:text-3xl leading-snug';
    return 'text-3xl sm:text-4xl leading-snug';
  }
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
    const chars = Array.from(target);
    const first = chars[0] || '';
    const dots = '•'.repeat(Math.min(4, Math.max(1, chars.length - 1)));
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
  const lastSettledUidRef = useRef<string>('');
  const completionSoundPlayedRef = useRef(false);
  const burstIdRef = useRef(0);
  const rafScrollRef = useRef<number | null>(null);
  const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ratedRef = useRef<Record<string, Rating>>({});
  const activeIndexRef = useRef<number>(Math.min(currentIndex, Math.max(0, cards.length - 1)));
  const allowScrollBypassRef = useRef<boolean>(false);
  const bypassTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockToastCooldownRef = useRef<number>(0);
  const lockShakeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lockToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickRef = useRef<boolean>(false);
  const touchStartYRef = useRef<number | null>(null);
  const holdShowTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdOpenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const radialDotRef = useRef<HTMLDivElement | null>(null);
  const radialRafRef = useRef<number | null>(null);
  const radialPendingVecRef = useRef<{ x: number; y: number } | null>(null);
  const holdSessionRef = useRef<{
    pointerId: number;
    cardIdx: number;
    startClientX: number;
    startClientY: number;
    anchorX: number;
    anchorY: number;
    isOpen: boolean;
    dir: RadialDirection | null;
    fromPill: boolean;
  } | null>(null);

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
  const [isRailHidden, setIsRailHidden] = useState<boolean>(loadRailHiddenPref);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(() =>
    Math.min(currentIndex, Math.max(0, cards.length - 1))
  );
  const [settledIndex, setSettledIndex] = useState<number>(() =>
    Math.min(currentIndex, Math.max(0, cards.length - 1))
  );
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
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const [lockShake, setLockShake] = useState(false);
  const [holdIndicator, setHoldIndicator] = useState<{ x: number; y: number } | null>(null);
  const [radialState, setRadialState] = useState<{
    anchorX: number;
    anchorY: number;
    dir: RadialDirection | null;
    cardIdx: number;
  } | null>(null);

  const speechRate = SPEED_OPTIONS[speechRateIdx];

  useEffect(() => {
    cardsRef.current = cards;
  }, [cards]);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  const getFirstUnratedIndex = useCallback((): number => {
    const list = cardsRef.current;
    for (let i = 0; i < list.length; i++) {
      if (ratedRef.current[list[i].uid] === undefined) return i;
    }
    return list.length;
  }, []);

  const triggerLockNudge = useCallback(
    (msg = 'Review dulu kartu ini! Tahan & geser layar') => {
      const now = Date.now();
      if (now - lockToastCooldownRef.current < 650) return;
      lockToastCooldownRef.current = now;
      setLockNotice(msg);
      setLockShake(false);
      requestAnimationFrame(() => setLockShake(true));
      if (!isMuted) playLockedBump();
      triggerHaptic([12, 24, 12]);
      if (lockShakeTimerRef.current) clearTimeout(lockShakeTimerRef.current);
      lockShakeTimerRef.current = setTimeout(() => setLockShake(false), 380);
      if (lockToastTimerRef.current) clearTimeout(lockToastTimerRef.current);
      lockToastTimerRef.current = setTimeout(() => setLockNotice(null), 1700);
    },
    [isMuted]
  );

  const toggleRailHidden = useCallback(() => {
    setIsRailHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(RAIL_HIDDEN_STORAGE_KEY, String(next));
      } catch {
        // Ignore
      }
      triggerHaptic(6);
      return next;
    });
  }, []);

  const cancelHoldGesture = useCallback(() => {
    if (holdShowTimerRef.current) {
      clearTimeout(holdShowTimerRef.current);
      holdShowTimerRef.current = null;
    }
    if (holdOpenTimerRef.current) {
      clearTimeout(holdOpenTimerRef.current);
      holdOpenTimerRef.current = null;
    }
    if (radialRafRef.current !== null) {
      cancelAnimationFrame(radialRafRef.current);
      radialRafRef.current = null;
    }
    radialPendingVecRef.current = null;
    holdSessionRef.current = null;
    setHoldIndicator(null);
    setRadialState(null);
  }, []);

  const applyGradient = useCallback((next: ScrollGradientTheme, showToast = false) => {
    setActiveGradient((current) => {
      setPrevGradient(current);
      return next;
    });
    if (showToast) {
      setThemeToast(next.name);
      setTimeout(() => {
        setThemeToast((cur) => (cur === next.name ? null : cur));
      }, 1500);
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

  // Scroll cleanly to initial card on mount or deck reset (O(1) pixel scroll, zero DOM querySelector)
  useEffect(() => {
    const container = feedRef.current;
    if (!container) return;
    const initIdx = Math.min(currentIndex, Math.max(0, cards.length - 1));
    container.scrollTop = initIdx * container.clientHeight;
    setActiveIndex(initIdx);
    setSettledIndex(initIdx);
    lastSettledUidRef.current = '';
    completionSoundPlayedRef.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length === 0 ? 0 : cards[0]?.uid]);

  // Passive O(1) scroll handler + 80ms settle debounce + forward scroll-lock safety clamp
  const handleFeedScroll = useCallback(() => {
    if (rafScrollRef.current !== null) return;

    rafScrollRef.current = requestAnimationFrame(() => {
      rafScrollRef.current = null;
      const el = feedRef.current;
      if (!el || el.clientHeight === 0) return;

      if (!allowScrollBypassRef.current) {
        const maxIdx = getFirstUnratedIndex();
        const maxScrollTop = maxIdx * el.clientHeight;
        if (el.scrollTop > maxScrollTop + 2) {
          el.scrollTop = maxScrollTop;
          triggerLockNudge();
        }
      }

      const idx = Math.max(
        0,
        Math.min(cardsRef.current.length, Math.round(el.scrollTop / el.clientHeight))
      );

      setActiveIndex((prev) => (prev === idx ? prev : idx));

      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      settleTimerRef.current = setTimeout(() => {
        setSettledIndex(idx);
      }, 85);
    });
  }, [getFirstUnratedIndex, triggerLockNudge]);

  useEffect(() => {
    return () => {
      if (rafScrollRef.current !== null) cancelAnimationFrame(rafScrollRef.current);
      if (settleTimerRef.current) clearTimeout(settleTimerRef.current);
      if (bypassTimerRef.current) clearTimeout(bypassTimerRef.current);
      if (lockShakeTimerRef.current) clearTimeout(lockShakeTimerRef.current);
      if (lockToastTimerRef.current) clearTimeout(lockToastTimerRef.current);
      if (holdShowTimerRef.current) clearTimeout(holdShowTimerRef.current);
      if (holdOpenTimerRef.current) clearTimeout(holdOpenTimerRef.current);
      if (radialRafRef.current !== null) cancelAnimationFrame(radialRafRef.current);
      stopSpeaking();
    };
  }, []);

  // Trigger audio, theme shift, and prefetch ONLY when scroll settles on a card
  useEffect(() => {
    const list = cardsRef.current;
    const isComplete = settledIndex >= list.length;
    const settledUid = isComplete ? '__complete__' : list[settledIndex]?.uid || '';
    if (!settledUid || settledUid === lastSettledUidRef.current) return;

    const isFirstSettled = lastSettledUidRef.current === '';
    lastSettledUidRef.current = settledUid;
    cardStartTimeRef.current = Date.now();
    setIsSpeaking(false);

    if (isComplete) {
      setCurrentIndex(list.length);
      setIsAutoFlow(false);
      if (!isMuted && !completionSoundPlayedRef.current) {
        completionSoundPlayedRef.current = true;
        playCompleteFanfare();
        triggerHaptic([15, 40, 20]);
      }
      return;
    }

    setCurrentIndex(settledIndex);

    if (isFirstSettled) {
      visitedForThemeRef.current.add(settledUid);
    } else {
      if (!isMuted) {
        playSwipeTick();
        triggerHaptic(6);
      }

      if (!visitedForThemeRef.current.has(settledUid)) {
        visitedForThemeRef.current.add(settledUid);
        cardsSinceShiftRef.current += 1;
        if (autoGradient && cardsSinceShiftRef.current >= nextShiftTargetRef.current) {
          rollRandomGradient(true);
        }
      }
    }

    const activeItem = list[settledIndex];
    const jpText = extractSpeechText(activeItem?.card);

    if (!isMuted && jpText) {
      if (config.studyMode === 'Standard' || config.studyMode === 'Audio') {
        speakWithIndicator(jpText);
      }
    }

    if (!isMuted) {
      const upcoming = list
        .slice(settledIndex + 1, settledIndex + 3)
        .map((item) => extractSpeechText(item.card))
        .filter(Boolean);
      if (upcoming.length > 0) {
        void prefetchJapaneseAudio(upcoming, { rateMultiplier: speechRate });
      }
    }
  }, [
    settledIndex,
    autoGradient,
    config.studyMode,
    isMuted,
    rollRandomGradient,
    setCurrentIndex,
    speakWithIndicator,
    speechRate,
  ]);

  const scrollToIndex = useCallback(
    (targetIdx: number, bypassLock = false) => {
      const container = feedRef.current;
      if (!container) return;
      const clampedEnd = Math.max(0, Math.min(cardsRef.current.length, targetIdx));
      if (!bypassLock) {
        const maxIdx = getFirstUnratedIndex();
        if (clampedEnd > maxIdx) {
          triggerLockNudge();
          return;
        }
      } else {
        allowScrollBypassRef.current = true;
        if (bypassTimerRef.current) clearTimeout(bypassTimerRef.current);
        bypassTimerRef.current = setTimeout(() => {
          allowScrollBypassRef.current = false;
        }, 700);
      }
      container.scrollTo({
        top: clampedEnd * container.clientHeight,
        behavior: 'smooth',
      });
    },
    [getFirstUnratedIndex, triggerLockNudge]
  );

  // Enforce forward scroll lock on wheel & mobile touch swipe
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (holdSessionRef.current?.isOpen) {
        e.preventDefault();
        return;
      }
      if (e.deltaY > 0 && !allowScrollBypassRef.current) {
        const maxIdx = getFirstUnratedIndex();
        if (activeIndexRef.current >= maxIdx && activeIndexRef.current < cardsRef.current.length) {
          e.preventDefault();
          triggerLockNudge();
        }
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      touchStartYRef.current = e.touches[0]?.clientY ?? null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (holdSessionRef.current?.isOpen) {
        e.preventDefault();
        return;
      }
      const startY = touchStartYRef.current;
      const curY = e.touches[0]?.clientY;
      if (startY === null || curY === undefined) return;
      const deltaY = startY - curY; // > 0 means swiping up (scrolling down to next card)
      if (deltaY > 8 && !allowScrollBypassRef.current) {
        const maxIdx = getFirstUnratedIndex();
        if (activeIndexRef.current >= maxIdx && activeIndexRef.current < cardsRef.current.length) {
          e.preventDefault();
          if (deltaY > 22) triggerLockNudge();
        }
      }
    };

    const onTouchEnd = () => {
      touchStartYRef.current = null;
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [getFirstUnratedIndex, triggerLockNudge]);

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

  // Hands-Free Auto-Reels loop
  useEffect(() => {
    if (!isAutoFlow || activeIndex >= cards.length) return;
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
      scrollToIndex(activeIndex + 1, true);
    }, 2300);
    return () => clearTimeout(nextTimer);
  }, [isAutoFlow, activeIndex, cards.length, revealedMap, revealCard, scrollToIndex]);

  const spawnBurst = useCallback((clientX: number, clientY: number, label: string) => {
    const box = containerBoxRef.current?.getBoundingClientRect();
    const x = box ? Math.max(48, Math.min(box.width - 48, clientX - box.left)) : 200;
    const y = box ? Math.max(90, Math.min(box.height - 110, clientY - box.top)) : 320;
    const id = ++burstIdRef.current;
    const tilt = Math.round((Math.random() - 0.5) * 18);
    setBursts((prev) => [...prev, { id, x, y, label, tilt }]);
    setTimeout(() => {
      setBursts((prev) => prev.filter((b) => b.id !== id));
    }, 640);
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
      if (ratedRef.current[item.uid] !== undefined) {
        scrollToIndex(idx + 1);
        return;
      }

      setIsRatingBusy(true);
      const durationMs = Date.now() - cardStartTimeRef.current;
      const meta = getRatingMeta(rating);

      ratedRef.current = { ...ratedRef.current, [item.uid]: rating };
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
          setTimeout(() => setComboBanner(null), 1500);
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
          setTimeout(() => setLevelUpBanner(null), 2500);
          if (!isMuted) playCompleteFanfare();
          triggerHaptic([18, 40, 24, 40, 28]);
        }
        return nextXp;
      });

      setXpPop({ id: Date.now(), text: `+${earnedXp} XP` });
      setTimeout(() => setXpPop(null), 850);

      if (tapCoords) {
        const burstLabel =
          rating === Rating.Easy
            ? `⚡ EASY +${earnedXp}`
            : rating === Rating.Good
              ? `GOOD 1x +${earnedXp}`
              : rating === Rating.Hard
                ? `HARD 2x +${earnedXp}`
                : `AGAIN 3x +${earnedXp}`;
        spawnBurst(tapCoords.x, tapCoords.y, burstLabel);
      } else if (rating === Rating.Easy && containerBoxRef.current) {
        const rect = containerBoxRef.current.getBoundingClientRect();
        spawnBurst(rect.left + rect.width / 2, rect.top + rect.height * 0.45, `⚡ EASY +${earnedXp}`);
      }

      await onRateCard(idx, rating, durationMs);

      setTimeout(() => {
        setIsRatingBusy(false);
        scrollToIndex(idx + 1, true);
      }, 150);
    },
    [combo, isMuted, isRatingBusy, onRateCard, scrollToIndex, spawnBurst]
  );

  // Start hold-to-review radial gesture (from card surface or bottom review pill)
  const startHoldGesture = useCallback(
    (
      e: React.PointerEvent<HTMLElement>,
      cardIdx: number,
      options?: { fromPill?: boolean }
    ) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const item = cardsRef.current[cardIdx];
      if (!item || isRatingBusy) return;
      if (ratedRef.current[item.uid] !== undefined) return;
      if (showVibePicker) return;

      const target = e.target as HTMLElement | null;
      if (!options?.fromPill && target?.closest('button, a, input, textarea')) return;

      const box = containerBoxRef.current?.getBoundingClientRect();
      if (!box) return;

      const fromPill = Boolean(options?.fromPill);
      const rawAnchorX = e.clientX - box.left;
      const rawAnchorY = fromPill ? box.height - 175 : e.clientY - box.top;
      const padX = 114;
      const padTop = 152;
      const padBottom = 150;
      const anchorX = Math.max(padX, Math.min(box.width - padX, rawAnchorX));
      const anchorY = Math.max(padTop, Math.min(box.height - padBottom, rawAnchorY));

      cancelHoldGesture();
      holdSessionRef.current = {
        pointerId: e.pointerId,
        cardIdx,
        startClientX: e.clientX,
        startClientY: e.clientY,
        anchorX,
        anchorY,
        isOpen: false,
        dir: null,
        fromPill,
      };

      const openRadialNow = () => {
        const s = holdSessionRef.current;
        if (!s || s.isOpen) return;
        s.isOpen = true;
        suppressClickRef.current = true;
        setHoldIndicator(null);
        setIsAutoFlow(false);
        setRadialState({
          anchorX: s.anchorX,
          anchorY: s.anchorY,
          dir: null,
          cardIdx: s.cardIdx,
        });
        if (!isMuted) playRadialOpen();
        triggerHaptic(14);
      };

      if (fromPill && Boolean(revealedMap[item.uid])) {
        holdOpenTimerRef.current = setTimeout(openRadialNow, PILL_HOLD_OPEN_MS);
      } else {
        holdShowTimerRef.current = setTimeout(() => {
          const s = holdSessionRef.current;
          if (!s || s.isOpen) return;
          setHoldIndicator({ x: rawAnchorX, y: e.clientY - box.top });
        }, 50);
        holdOpenTimerRef.current = setTimeout(openRadialNow, HOLD_OPEN_MS);
      }
    },
    [cancelHoldGesture, isMuted, isRatingBusy, revealedMap, showVibePicker]
  );

  // Global pointer tracking while holding/dragging radial review wheel
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const s = holdSessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      const dx = e.clientX - s.startClientX;
      const dy = e.clientY - s.startClientY;
      const dist = Math.hypot(dx, dy);

      if (!s.isOpen) {
        const activeRevealed = Boolean(revealedMap[cardsRef.current[s.cardIdx]?.uid || '']);
        if (s.fromPill && activeRevealed && dist > 10) {
          // Instant radial bloom when dragging straight from the bottom pill
          if (holdOpenTimerRef.current) clearTimeout(holdOpenTimerRef.current);
          holdOpenTimerRef.current = null;
          s.isOpen = true;
          const initialDir = resolveRadialDirection(dx, dy);
          s.dir = initialDir;
          suppressClickRef.current = true;
          setHoldIndicator(null);
          setIsAutoFlow(false);
          setRadialState({
            anchorX: s.anchorX,
            anchorY: s.anchorY,
            dir: initialDir,
            cardIdx: s.cardIdx,
          });
          if (!isMuted) playRadialOpen();
          triggerHaptic(14);
          return;
        } else if (dist > HOLD_MOVE_CANCEL_PX) {
          cancelHoldGesture();
          return;
        } else {
          return;
        }
      }

      // Move the orbiting dot directly via DOM ref + rAF (zero React re-render per pointer pixel!)
      const dotDist = dist >= RADIAL_DEADZONE_PX ? RADIAL_ORBIT_PX : Math.min(RADIAL_ORBIT_PX, dist * 0.7);
      const scale = dist > 0 ? dotDist / dist : 0;
      radialPendingVecRef.current = { x: dx * scale, y: dy * scale };
      if (radialRafRef.current === null) {
        radialRafRef.current = requestAnimationFrame(() => {
          radialRafRef.current = null;
          const vec = radialPendingVecRef.current;
          if (vec && radialDotRef.current) {
            radialDotRef.current.style.transform = `translate3d(${vec.x.toFixed(1)}px, ${vec.y.toFixed(1)}px, 0) translate(-50%, -50%)`;
            radialDotRef.current.style.opacity = Math.hypot(vec.x, vec.y) > 4 ? '1' : '0';
          }
        });
      }

      // Only trigger React state update when crossing into a DIFFERENT quadrant
      const nextDir = resolveRadialDirection(dx, dy);
      if (nextDir !== s.dir) {
        s.dir = nextDir;
        if (nextDir !== null) {
          if (!isMuted) playRadialTick();
          triggerHaptic(7);
        }
        setRadialState((prev) => (prev ? { ...prev, dir: nextDir } : null));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const s = holdSessionRef.current;
      if (!s || e.pointerId !== s.pointerId) return;

      const wasOpen = s.isOpen;
      const selectedDir = s.dir;
      const targetIdx = s.cardIdx;
      const releaseCoords = { x: e.clientX, y: e.clientY };

      cancelHoldGesture();

      if (wasOpen) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 120);

        const opt = getRadialOption(selectedDir);
        if (opt) {
          void handleRate(targetIdx, opt.rating, releaseCoords);
        } else {
          triggerHaptic(5);
        }
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [cancelHoldGesture, handleRate, isMuted, revealedMap]);

  const handleCardSurfaceClick = useCallback(
    (_e: React.MouseEvent<HTMLDivElement>, item: SessionReviewCard) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        return;
      }
      if (isAutoFlow) setIsAutoFlow(false);
      revealCard(item);
    },
    [isAutoFlow, revealCard]
  );

  const handlePeekHint = useCallback(
    (uid: string) => {
      setHintedMap((prev) => ({ ...prev, [uid]: true }));
      if (!isMuted) playHintTick();
      triggerHaptic(5);
    },
    [isMuted]
  );

  // Keyboard shortcuts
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
      } else if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        toggleRailHidden();
      } else if (item && ratedRef.current[item.uid] === undefined) {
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
    revealCard,
    rollRandomGradient,
    scrollToIndex,
    speakWithIndicator,
    toggleAutoFlow,
    toggleRailHidden,
  ]);

  const activeItem = activeIndex < cards.length ? cards[activeIndex] : null;
  const activeIsRevealed = activeItem ? Boolean(revealedMap[activeItem.uid]) : false;
  const activeRated = activeItem ? ratedMap[activeItem.uid] : undefined;
  const activeIsLocked = Boolean(activeItem && activeRated === undefined);
  const activeJpSpeech = activeItem ? extractSpeechText(activeItem.card) : '';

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
      className="fixed inset-0 z-50 bg-[#09090b] text-zinc-100 flex justify-center overflow-hidden"
      style={{
        backgroundImage: `radial-gradient(circle at 50% 42%, ${activeGradient.outerGlow}, transparent 62%)`,
      }}
    >
      {/* Desktop Left/Bottom Subtle Shortcut Guide */}
      <div className="hidden lg:flex fixed bottom-5 left-5 z-20 items-center gap-2 px-3.5 py-1.5 rounded-full liquid-glass-pill border border-white/15 text-[11px] text-zinc-300">
        <span><kbd className="text-white font-bold">Space</kbd> Buka</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">Tahan+Geser</kbd> Nilai</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">1-4</kbd> Keyboard</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">R</kbd> Suara</span>
        <span>·</span>
        <span><kbd className="text-white font-bold">M</kbd> Menu</span>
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

        {/* Zero-cost Soft Radial Caustic Orbs (replaces expensive Gaussian blur filters on low-end GPUs) */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: `radial-gradient(circle at 18% 22%, ${activeGradient.orbRgba} 0%, transparent 52%), radial-gradient(circle at 85% 78%, ${activeGradient.outerGlow} 0%, transparent 50%)`,
          }}
        />

        {/* Top Progress Hairline */}
        <div className="absolute top-0 inset-x-0 h-[3px] bg-white/10 z-40">
          <div
            className="h-full transition-[width] duration-300"
            style={{ width: `${progressPct}%`, backgroundColor: activeGradient.swatch }}
          />
        </div>

        {/* Floating Rating Coordinate Bursts */}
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
            <div className="px-4 py-2 rounded-full bg-emerald-400 text-zinc-950 font-extrabold text-sm shadow-xl border border-white/50 whitespace-nowrap">
              {b.label}
            </div>
          </div>
        ))}

        {/* Hold Anticipation Ring (lightweight GPU scale/opacity ring) */}
        {holdIndicator && !radialState && (
          <div
            className="absolute z-40 pointer-events-none"
            style={{
              left: holdIndicator.x,
              top: holdIndicator.y,
              transform: 'translate(-50%, -50%)',
            }}
          >
            <div className="w-11 h-11 rounded-full border-2 border-white/45 bg-white/10" />
          </div>
        )}

        {/* Minimal GPU-friendly Radial Review Wheel */}
        {radialState && (
          <RadialReviewOverlay
            anchorX={radialState.anchorX}
            anchorY={radialState.anchorY}
            dir={radialState.dir}
            dotRef={radialDotRef}
          />
        )}

        {/* Scroll Lock Nudge Toast */}
        {lockNotice && (
          <div className="absolute bottom-24 left-1/2 -translate-x-1/2 z-40 px-3.5 py-1.5 rounded-full bg-zinc-950/90 border border-amber-300/45 text-amber-200 text-[11px] font-bold shadow-xl inline-flex items-center gap-1.5 whitespace-nowrap animate-fade-in-up pointer-events-none">
            <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            {lockNotice}
          </div>
        )}

        {/* Floating Top HUD */}
        <header className="absolute top-0 inset-x-0 z-30 px-3 pt-3 pb-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none">
          <div className="flex items-center gap-1.5 pointer-events-auto">
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                onBackToSetup();
              }}
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer"
              title="Kembali ke Setup"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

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
                className="px-2.5 py-1 rounded-full text-zinc-950 inline-flex items-center gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.55)]"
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
                className={`px-2.5 py-1 rounded-full border text-[11px] font-extrabold inline-flex items-center gap-1 shadow-[inset_0_1px_0_rgba(255,255,255,0.3)] ${comboBadge.styleClass}`}
              >
                <Flame className="w-3.5 h-3.5 fill-current" />
                {comboBadge.label}
              </span>
            )}

            <span className="px-2.5 py-1 rounded-full liquid-glass-pill border border-white/20 text-[11px] font-mono font-bold text-zinc-100">
              {Math.min(activeIndex + 1, cards.length)}/{cards.length}
            </span>

            <button
              type="button"
              onClick={() => setShowVibePicker((v) => !v)}
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer relative"
              title={`Tema Gradient: ${activeGradient.name}`}
            >
              <Palette className="w-4 h-4" style={{ color: activeGradient.swatch }} />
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
              className="w-9 h-9 rounded-full liquid-glass-droplet border border-white/20 flex items-center justify-center text-white active:scale-90 transition-transform cursor-pointer"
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
                className="absolute right-0 top-11 w-64 p-3 rounded-3xl liquid-glass-card border border-white/20 bg-zinc-950/90 backdrop-blur-md z-50 space-y-2.5 animate-scale-in"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-extrabold text-white">{activeGradient.name}</p>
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

                <div className="grid grid-cols-6 gap-1.5 max-h-56 overflow-y-auto custom-scrollbar pr-0.5">
                  {SCROLL_GRADIENT_DB.map((g) => {
                    const isSelected = activeGradient.id === g.id;
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => selectLockedGradient(g)}
                        title={g.name}
                        className={`h-8 rounded-lg border flex items-center justify-center relative cursor-pointer ${
                          isSelected ? 'border-white ring-1 ring-white/60' : 'border-white/15'
                        }`}
                        style={{ backgroundImage: g.cardBackground }}
                      >
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: g.swatch }}
                        />
                        {isSelected && (
                          <Check className="w-2.5 h-2.5 text-white absolute right-0.5 bottom-0.5" />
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
              className="absolute inset-y-0 left-0 opacity-30 transition-[width] duration-300"
              style={{ width: `${xpPct}%`, backgroundColor: activeGradient.swatch }}
            />
            <Zap className="w-3 h-3 relative z-10" style={{ color: activeGradient.swatch }} />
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

        {/* Floating XP Pop */}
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

        {/* Level Up Celebration Banner */}
        {levelUpBanner && (
          <div
            className="absolute top-32 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full text-zinc-950 text-xs font-extrabold shadow-xl animate-scale-in pointer-events-none whitespace-nowrap border border-white/40"
            style={{ backgroundColor: activeGradient.swatch }}
          >
            {levelUpBanner}
          </div>
        )}

        {/* Virtualized Vertical Snap Feed (only ±2 cards around viewport mount children!) */}
        <div
          ref={feedRef}
          onScroll={handleFeedScroll}
          onClick={() => showVibePicker && setShowVibePicker(false)}
          className="relative z-10 h-full w-full overflow-y-scroll snap-y snap-mandatory hide-scrollbar"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {cards.map((item, idx) => {
            const inWindow = Math.abs(idx - activeIndex) <= RENDER_WINDOW_RADIUS;
            if (!inWindow) {
              return (
                <section
                  key={item.uid}
                  className="h-full w-full snap-start snap-always"
                  style={{ contain: 'strict' }}
                />
              );
            }

            return (
              <MemoScrollSlide
                key={item.uid}
                item={item}
                idx={idx}
                isActiveCard={idx === activeIndex}
                isRevealed={Boolean(revealedMap[item.uid])}
                isHinted={Boolean(hintedMap[item.uid])}
                rated={ratedMap[item.uid]}
                isSpeaking={idx === activeIndex && isSpeaking}
                isExpanded={isRailHidden}
                studyMode={config.studyMode}
                hideLabel={config.hideLabel}
                theme={activeGradient}
                onCardClick={handleCardSurfaceClick}
                onCardPointerDown={startHoldGesture}
                onPeekHint={handlePeekHint}
                onSpeak={speakWithIndicator}
              />
            );
          })}

          {/* End-of-Feed Session Complete Snap Card */}
          <section
            className="h-full w-full snap-start snap-always relative flex flex-col justify-center items-center px-6 text-center"
            style={{ contain: 'layout style' }}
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
                    ratedRef.current = {};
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
                    ratedRef.current = {};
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

        {/* Single Lifted Right-Side TikTok Action Rail (hideable from bottom-right toggle) */}
        {activeItem && (
          <div
            aria-hidden={isRailHidden}
            className={`absolute right-2.5 bottom-24 flex flex-col items-center gap-3 z-20 transition-[transform,opacity] duration-250 ease-out will-change-transform ${
              isRailHidden
                ? 'translate-x-14 opacity-0 pointer-events-none scale-95'
                : 'translate-x-0 opacity-100 pointer-events-auto scale-100'
            }`}
          >
            <RailButton
              onClick={() => {
                if (activeJpSpeech) speakWithIndicator(activeJpSpeech);
              }}
              title="Putar ulang audio (R)"
              label="Suara"
              active={isSpeaking}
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
              onClick={() => revealCard(activeItem)}
              title="Buka / sembunyikan jawaban (Space)"
              label={activeIsRevealed ? 'Tutup' : 'Intip'}
              active={activeIsRevealed}
              activeStyle={
                activeIsRevealed
                  ? {
                      backgroundColor: activeGradient.accentPillBg,
                      borderColor: activeGradient.accentPillBorder,
                      color: activeGradient.accentTextStyle,
                    }
                  : undefined
              }
            >
              {activeIsRevealed ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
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
              onClick={() => void handleRate(activeIndex, Rating.Easy)}
              title="Langsung Easy & lanjut (4 / Tahan & geser kanan)"
              label="Easy"
              activeClass="bg-emerald-400/20 border-emerald-400/40 text-emerald-300"
              active
            >
              <Zap className="w-5 h-5" />
            </RailButton>

            <RailButton
              onClick={() => scrollToIndex(activeIndex + 1)}
              title={activeIsLocked ? 'Review dulu kartu ini sebelum lanjut' : 'Kartu berikutnya (↓)'}
              label={activeIsLocked ? 'Kunci' : 'Next'}
              active={activeIsLocked}
              activeClass="border-amber-300/35 text-amber-200/80"
            >
              {activeIsLocked ? (
                <Lock className="w-4 h-4" />
              ) : (
                <ChevronDown className="w-5 h-5" />
              )}
            </RailButton>
          </div>
        )}

        {/* Single Lifted Bottom Bar: Hold-to-Review Trigger + Right-Rail Hide/Show Toggle */}
        {activeItem && (
          <div className="absolute bottom-0 inset-x-0 z-20 px-3 pb-[calc(0.85rem+env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-black/85 via-black/45 to-transparent">
            {isAutoFlow && (
              <div className="mb-2 flex items-center justify-center gap-1.5 text-[10px] font-bold text-amber-300">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-300" />
                Auto-Reels aktif · Tap layar untuk jeda
              </div>
            )}

            <div className="flex items-center gap-2">
              <div className={`flex-1 min-w-0 ${lockShake ? 'animate-lock-shake' : ''}`}>
                {activeRated !== undefined ? (
                  <button
                    type="button"
                    onClick={() => scrollToIndex(activeIndex + 1)}
                    className="w-full py-3 px-4 rounded-2xl liquid-glass-pill border border-white/20 text-xs font-bold text-zinc-100 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                  >
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${getRatingMeta(activeRated).badgeClass}`}
                    >
                      {getRatingMeta(activeRated).text}
                    </span>
                    <span className="text-zinc-200/90 inline-flex items-center gap-1">
                      Geser ke atas untuk lanjut
                      <ChevronDown className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ) : !activeIsRevealed ? (
                  <button
                    type="button"
                    onPointerDown={(e) => startHoldGesture(e, activeIndex, { fromPill: true })}
                    onClick={() => {
                      if (suppressClickRef.current) {
                        suppressClickRef.current = false;
                        return;
                      }
                      revealCard(activeItem, true);
                    }}
                    className="w-full py-3 px-3 rounded-2xl liquid-glass-pill border border-white/20 text-[11px] font-bold tracking-wider uppercase text-zinc-100 flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer touch-none select-none"
                  >
                    <Eye className="w-4 h-4 shrink-0" />
                    <span className="truncate">Tap buka arti · Tahan &amp; geser nilai</span>
                  </button>
                ) : (
                  <div
                    role="button"
                    tabIndex={0}
                    onPointerDown={(e) => startHoldGesture(e, activeIndex, { fromPill: true })}
                    onContextMenu={(e) => e.preventDefault()}
                    style={{
                      borderColor: activeGradient.accentPillBorder,
                    }}
                    className="w-full py-2.5 px-3 rounded-2xl liquid-glass-pill border text-zinc-100 flex flex-col items-center justify-center gap-1 active:scale-[0.98] transition-transform cursor-grab active:cursor-grabbing touch-none select-none"
                  >
                    <span className="text-[11px] font-extrabold tracking-wide uppercase inline-flex items-center gap-1.5">
                      <span
                        className="w-2 h-2 rounded-full"
                        style={{ backgroundColor: activeGradient.swatch }}
                      />
                      Tahan &amp; geser untuk review
                    </span>
                    <div className="flex items-center justify-center gap-2.5 text-[10px] font-bold">
                      <span className="text-rose-300">↑ 3x</span>
                      <span className="text-amber-300">← 2x</span>
                      <span className="text-sky-300">↓ 1x</span>
                      <span className="text-emerald-300">→ ✓</span>
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={toggleRailHidden}
                title={isRailHidden ? 'Tampilkan menu kanan (M)' : 'Sembunyikan menu kanan (M)'}
                aria-label={isRailHidden ? 'Tampilkan menu kanan' : 'Sembunyikan menu kanan'}
                style={
                  isRailHidden
                    ? {
                        borderColor: activeGradient.accentPillBorder,
                        color: activeGradient.swatch,
                      }
                    : undefined
                }
                className="w-11 h-11 shrink-0 rounded-2xl liquid-glass-droplet border border-white/20 flex items-center justify-center text-white active:scale-90 transition-all cursor-pointer"
              >
                {isRailHidden ? (
                  <PanelRightOpen className="w-4.5 h-4.5" />
                ) : (
                  <PanelRightClose className="w-4.5 h-4.5" />
                )}
              </button>
            </div>

            {activeRated === undefined && (
              <div className="mt-1.5 flex items-center justify-center gap-1 text-[10px] text-zinc-400/85">
                <Lock className="w-2.5 h-2.5 text-amber-300/80" />
                <span>Review dulu sebelum scroll ke kartu berikutnya</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function RadialReviewOverlay({
  anchorX,
  anchorY,
  dir,
  dotRef,
}: {
  anchorX: number;
  anchorY: number;
  dir: RadialDirection | null;
  dotRef: React.RefObject<HTMLDivElement | null>;
}) {
  const activeOpt = getRadialOption(dir);
  const ringRadius = 102;
  const ringCirc = 2 * Math.PI * ringRadius;
  const quarterArc = ringCirc * 0.25;

  return (
    <div
      className="absolute inset-0 z-50 touch-none select-none pointer-events-auto bg-black/55"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        className="absolute animate-radial-bloom will-change-transform"
        style={{
          left: anchorX,
          top: anchorY,
          width: 216,
          height: 216,
          transform: 'translate(-50%, -50%)',
        }}
      >
        {/* Clean flat translucent dial surface (no heavy blur or multi-layer neon shadow) */}
        <div
          className="absolute inset-0 rounded-full bg-zinc-950/90 border"
          style={{
            borderColor: activeOpt ? `${activeOpt.color}88` : 'rgba(255,255,255,0.16)',
          }}
        />

        {/* Lightweight SVG quadrant arc (zero SVG filters!) */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 216 216">
          {activeOpt && (
            <circle
              cx="108"
              cy="108"
              r={ringRadius}
              fill="none"
              stroke={activeOpt.color}
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={`${quarterArc} ${ringCirc}`}
              transform={`rotate(${activeOpt.angleDeg} 108 108)`}
            />
          )}
        </svg>

        {/* Subtle orbiting direction dot (lives in clean gap r=39px between center & outer nodes, moved via ref+rAF) */}
        <div
          ref={dotRef}
          className="absolute left-1/2 top-1/2 w-2.5 h-2.5 rounded-full pointer-events-none will-change-transform"
          style={{
            backgroundColor: activeOpt ? activeOpt.color : 'rgba(255,255,255,0.7)',
            opacity: 0,
            transform: 'translate3d(0px, 0px, 0) translate(-50%, -50%)',
          }}
        />

        {/* 4 Clean Minimal Direction Nodes (fixed size + GPU scale only) */}
        {RADIAL_OPTIONS.map((opt) => {
          const isSelected = dir === opt.dir;
          return (
            <div
              key={opt.dir}
              className="absolute w-[52px] h-[52px] rounded-full flex flex-col items-center justify-center pointer-events-none will-change-transform transition-[transform,background-color] duration-120"
              style={{
                left: 108 + opt.offsetX,
                top: 108 + opt.offsetY,
                transform: `translate(-50%, -50%) scale(${isSelected ? 1.14 : 1})`,
                backgroundColor: isSelected ? opt.bgActive : 'rgba(255,255,255,0.06)',
                border: `1px solid ${isSelected ? 'rgba(255,255,255,0.45)' : `${opt.color}40`}`,
                color: isSelected ? '#09090b' : opt.color,
              }}
            >
              <span className="text-[13px] font-black leading-none">{opt.shortSub}</span>
              <span className="text-[9px] font-bold leading-none mt-1 opacity-90">
                {opt.label}
              </span>
            </div>
          );
        })}

        {/* Clean Center Status Hub */}
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[60px] h-[60px] rounded-full bg-zinc-900/95 border border-white/12 flex flex-col items-center justify-center text-center px-1 pointer-events-none">
          {activeOpt ? (
            <span
              className="text-[10px] font-extrabold leading-tight"
              style={{ color: activeOpt.color }}
            >
              {activeOpt.detail}
            </span>
          ) : (
            <span className="text-[10px] font-semibold text-zinc-400">Batal</span>
          )}
        </div>
      </div>
    </div>
  );
}

const MemoScrollSlide = memo(function MemoScrollSlide({
  item,
  idx,
  isActiveCard,
  isRevealed,
  isHinted,
  rated,
  isSpeaking,
  isExpanded,
  studyMode,
  hideLabel,
  theme,
  onCardClick,
  onCardPointerDown,
  onPeekHint,
  onSpeak,
}: {
  item: SessionReviewCard;
  idx: number;
  isActiveCard: boolean;
  isRevealed: boolean;
  isHinted: boolean;
  rated: Rating | undefined;
  isSpeaking: boolean;
  isExpanded: boolean;
  studyMode: string;
  hideLabel: boolean;
  theme: ScrollGradientTheme;
  onCardClick: (e: React.MouseEvent<HTMLDivElement>, item: SessionReviewCard, idx: number) => void;
  onCardPointerDown: (e: React.PointerEvent<HTMLElement>, idx: number) => void;
  onPeekHint: (uid: string) => void;
  onSpeak: (text: string) => void;
}) {
  const card = item.card as any;
  const isBunpou = 'formula_template' in card || 'formula' in card;
  const isKanjiData = 'onyomi' in card;
  const data4 = ('data4' in card ? card.data4 : 'notes' in card ? card.notes : null) as
    | string
    | null
    | undefined;
  const jpSpeech = extractSpeechText(card);
  const hintPreview = buildHintText(card, studyMode);
  const wordTypeBadge =
    card.type && card.type !== 'kotoba' && card.type !== 'custom' && card.type !== 'bunpou_example'
      ? card.type
      : null;

  return (
    <section
      className="h-full w-full snap-start snap-always relative flex flex-col select-none overflow-hidden"
      style={{ contain: 'layout style paint' }}
    >
      <div
        onClick={(e) => onCardClick(e, item, idx)}
        onPointerDown={(e) => onCardPointerDown(e, idx)}
        onContextMenu={(e) => e.preventDefault()}
        className={`flex-1 flex flex-col pt-22 pb-28 cursor-pointer relative z-10 overflow-y-auto hide-scrollbar transition-[padding] duration-300 ease-out ${
          isExpanded ? 'px-6' : 'px-5 pr-20'
        }`}
      >
        <div className="my-auto w-full">
          {/* Card Meta Badges */}
          <div className="flex flex-wrap items-center gap-1.5 mb-5">
            {!hideLabel && card.chapter && (
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/10 text-zinc-200 border border-white/15">
                {card.chapter}
              </span>
            )}
            {!hideLabel && card.level && card.level !== '-' && (
              <span
                className="px-2.5 py-0.5 rounded-full text-[11px] font-bold border"
                style={{
                  backgroundColor: theme.accentPillBg,
                  borderColor: theme.accentPillBorder,
                  color: theme.accentTextStyle,
                }}
              >
                {card.level}
              </span>
            )}
            {!hideLabel && wordTypeBadge && (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-white/5 text-zinc-300 border border-white/10">
                {wordTypeBadge}
              </span>
            )}
            {isActiveCard && isSpeaking && (
              <span
                className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 inline-flex items-center gap-1 text-[10px] font-bold"
                style={{ color: theme.swatch }}
              >
                <span className="w-1 h-2.5 rounded-full bg-current" />
                <span className="w-1 h-3.5 rounded-full bg-current" />
                <span className="w-1 h-2 rounded-full bg-current" />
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

          {isBunpou ? (
            <ScrollBunpouBody
              card={card}
              mode={studyMode}
              isRevealed={isRevealed}
              isExpanded={isExpanded}
              theme={theme}
            />
          ) : (
            <ScrollVocabBody
              card={card}
              mode={studyMode}
              isKanjiData={isKanjiData}
              data4={data4}
              isRevealed={isRevealed}
              isHinted={isHinted}
              isExpanded={isExpanded}
              hintPreview={hintPreview}
              onPeekHint={() => onPeekHint(item.uid)}
              onSpeakJapanese={() => {
                if (jpSpeech) onSpeak(jpSpeech);
              }}
              theme={theme}
            />
          )}
        </div>
      </div>
    </section>
  );
});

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
        className={`w-10 h-10 rounded-full liquid-glass-droplet border flex items-center justify-center group-active:scale-90 transition-transform ${
          active && activeClass ? activeClass : 'border-white/20 text-white'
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
      className={`relative overflow-hidden p-4 rounded-3xl border liquid-glass-card animate-fade-in-up active:scale-[0.985] transition-transform ${className}`}
    >
      <div
        className="pointer-events-none absolute inset-x-4 top-0 h-[1px] opacity-80"
        style={{
          background:
            'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.65) 50%, transparent 100%)',
        }}
      />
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
  isExpanded,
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
  isExpanded: boolean;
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
        <p className={`${getMeaningSizeClass(meaningText, isExpanded)} font-bold text-white break-words transition-[font-size] duration-300`}>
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
            <p className={`${getJpSizeClass(jpText, isExpanded)} jp-text text-white break-words`}>
              {renderKanjiWithFadedKana(jpText)}
            </p>
            {subJp && (
              <p
                className={`jp-text ${getSubJpSizeClass(subJp, isExpanded)} font-medium break-words`}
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
              className="w-20 h-20 rounded-full liquid-glass-droplet border border-white/25 flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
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
            <p className={`${getJpSizeClass(jpText, isExpanded)} jp-text text-white break-words`}>
              {renderKanjiWithFadedKana(jpText)}
            </p>
            {subJp && (
              <p
                className={`jp-text ${getSubJpSizeClass(subJp, isExpanded)} break-words`}
                style={{ color: theme.accentTextStyle }}
              >
                {subJp}
              </p>
            )}
            <p className={`${getMeaningSizeClass(meaningText, isExpanded)} font-bold text-zinc-100 break-words pt-1`}>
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
        <p className={`${getJpSizeClass(jpText, isExpanded)} jp-text text-white break-words`}>
          {renderKanjiWithFadedKana(jpText)}
        </p>
        {showFrontSubKana && (
          <p className={`jp-text ${getSubJpSizeClass(subJp, isExpanded)} text-zinc-300/80 mt-2 break-words`}>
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
              className={`jp-text ${getSubJpSizeClass(subJp, isExpanded)} font-medium break-words`}
              style={{ color: theme.accentTextStyle }}
            >
              {subJp}
            </p>
          )}
          <p className={`${getMeaningSizeClass(meaningText, isExpanded)} font-bold text-white break-words`}>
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
  isExpanded,
  theme,
}: {
  card: any;
  mode: string;
  isRevealed: boolean;
  isExpanded: boolean;
  theme: ScrollGradientTheme;
}) {
  const formulaText = card.formula_template || card.formula;
  const notesText = card.ui_notes || card.explanation;

  return (
    <div className="space-y-4">
      {mode === 'Reverse' ? (
        <>
          <p className={`${isExpanded ? 'text-3xl' : 'text-2xl'} font-bold text-white leading-snug`}>
            {card.meaning}
          </p>
          {!isRevealed ? (
            <p className="text-xs text-zinc-300/80 flex items-center gap-1.5 pt-2">
              <Eye className="w-3.5 h-3.5" />
              Tap untuk lihat pola bunpou &amp; contoh
            </p>
          ) : (
            <LiquidRevealCard theme={theme}>
              <p
                className={`jp-text ${isExpanded ? 'text-4xl' : 'text-3xl'} font-bold`}
                style={{ color: theme.accentTextStyle }}
              >
                {renderKanjiWithFadedKana(card.title)}
              </p>
              {formulaText && (
                <p className={`font-mono ${isExpanded ? 'text-base' : 'text-sm'} bg-black/30 px-3 py-2 rounded-xl border border-white/15 text-zinc-100`}>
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
                      <p className={`jp-text ${isExpanded ? 'text-base' : 'text-sm'} text-white mb-0.5`}>{ex.jp}</p>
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
          <p className={`jp-text ${isExpanded ? 'text-4xl sm:text-5xl' : 'text-3xl sm:text-4xl'} font-bold text-white leading-snug`}>
            {renderKanjiWithFadedKana(card.title)}
          </p>
          {formulaText && (
            <p className={`font-mono ${isExpanded ? 'text-base' : 'text-sm'} bg-white/10 px-3 py-2 rounded-xl border border-white/15 text-zinc-100`}>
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
              <p className={`${isExpanded ? 'text-xl' : 'text-lg'} font-bold text-white`}>{card.meaning}</p>
              {notesText && (
                <p className="text-xs text-zinc-300 italic border-l-2 border-white/30 pl-3">
                  {notesText}
                </p>
              )}
              {Array.isArray(card.examples) && card.examples.length > 0 && (
                <div className="space-y-2 pt-1">
                  {card.examples.slice(0, 3).map((ex: any, i: number) => (
                    <div key={i} className="p-2.5 rounded-xl bg-black/25 border border-white/10 text-xs">
                      <p className={`jp-text ${isExpanded ? 'text-base' : 'text-sm'} text-white mb-0.5`}>{ex.jp}</p>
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
