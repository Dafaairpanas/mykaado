import { useState, useEffect, useCallback, useRef } from "react";
import { useParams, useNavigate, useSearchParams } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { Rating, State } from "ts-fsrs";
import type { CustomDeck, CustomCard, FSRSProgress } from "@/types";
import { ArrowLeft, Volume2, Mouse, AlertCircle } from "lucide-react";
import { hasKanji } from "@/lib/utils";
import { MouseShortcutWidget } from "@/components/flashcard/MouseShortcutWidget";
import { MouseShortcutModal } from "@/components/flashcard/MouseShortcutModal";
import type { MouseShortcutConfig, MouseInputCode } from "@/types/shortcuts";
import { loadMouseShortcutConfig, saveMouseShortcutConfig } from "@/lib/mouse-shortcuts";

type StudyMode = "Standard" | "Reverse" | "Kanji" | "Mix";

interface ReviewCard {
  card: CustomCard;
  progress: FSRSProgress;
}

// Fisher-Yates shuffle
function shuffleArray<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Helper to render Japanese text where Kana is faded if Kanji is present
function renderKanjiWithFadedKana(text: string | undefined | null | boolean) {
  if (typeof text !== "string" || !text) return null;
  const hasKanji = /[\u4E00-\u9FAF\u3400-\u4DBF]/.test(text);
  if (!hasKanji) return <>{text}</>;

  const parts = text.split(/([\u4E00-\u9FAF\u3400-\u4DBF]+)/);

  return (
    <>
      {parts.map((part, i) => {
        if (/^[\u4E00-\u9FAF\u3400-\u4DBF]+$/.test(part)) {
          return <span key={i}>{part}</span>;
        } else if (part) {
          return (
            <span key={i} className="opacity-40">
              {part}
            </span>
          );
        }
        return null;
      })}
    </>
  );
}

// Dynamic Japanese font size based on text length
function getJpFontSizeClass(text: string | undefined | null) {
  if (!text) return "text-4xl sm:text-5xl md:text-6xl leading-tight py-1";
  const len = text.length;
  if (len > 24) return "text-lg sm:text-xl md:text-2xl leading-relaxed py-1";
  if (len > 14) return "text-xl sm:text-2xl md:text-3xl leading-normal py-1";
  if (len > 6) return "text-3xl sm:text-4xl md:text-5xl leading-snug py-1";
  return "text-5xl sm:text-6xl md:text-7xl lg:text-8xl leading-snug py-1.5";
}

function getSecondaryJpFontSizeClass(text: string | undefined | null) {
  if (!text) return "text-base sm:text-lg md:text-xl leading-normal";
  const len = text.length;
  if (len > 24) return "text-xs sm:text-sm md:text-base leading-relaxed mt-1";
  if (len > 14) return "text-sm sm:text-base md:text-lg leading-normal mt-1";
  return "text-base sm:text-lg md:text-2xl leading-normal mt-1.5";
}

function getMeaningFontSizeClass(text: string | undefined | null) {
  if (!text) return "text-2xl sm:text-3xl md:text-4xl leading-snug py-1";
  const len = text.length;
  if (len > 60) return "text-sm sm:text-base md:text-lg leading-relaxed py-1";
  if (len > 35) return "text-base sm:text-lg md:text-xl lg:text-2xl leading-snug py-1";
  if (len > 18) return "text-xl sm:text-2xl md:text-3xl leading-snug py-1";
  return "text-2xl sm:text-3xl md:text-4xl lg:text-5xl leading-snug py-1.5";
}

function renderData4(data4: string | undefined | null) {
  if (!data4 || !data4.trim()) return null;
  return (
    <div className="mt-3 px-3.5 py-2 rounded-xl bg-[var(--color-bg-nav)]/80 border border-[var(--color-border-main)]/30 text-xs sm:text-sm text-[var(--color-text-muted)] font-normal text-center max-w-xl mx-auto leading-relaxed break-words shadow-sm">
      <span className="opacity-90">{data4}</span>
    </div>
  );
}

export default function AnkiStudy() {
  const { deckId } = useParams<{ deckId: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // Mode: Standard, Reverse, Kanji, Mix (matching Flashcard.tsx)
  const initialMode =
    (searchParams.get("mode") as StudyMode) ||
    (localStorage.getItem("mykaado_custom_study_mode") as StudyMode) ||
    "Standard";
  const [studyMode, setStudyMode] = useState<StudyMode>(initialMode);
  const [batchSize, setBatchSize] = useState(0);

  const [deck, setDeck] = useState<CustomDeck | null>(null);
  const [deckMap, setDeckMap] = useState<Map<string, string>>(new Map());
  const [hideLabel, setHideLabel] = useState(false);

  const [cards, setCards] = useState<ReviewCard[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFlipped, setIsFlipped] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  // Transition state to prevent card spoiler when advancing
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [skipFlipAnimation, setSkipFlipAnimation] = useState(false);
  const isRatingRef = useRef(false);

  const [cardStartTime, setCardStartTime] = useState(Date.now());
  const [totalReviewed, setTotalReviewed] = useState(0);
  const [againCount, setAgainCount] = useState(0);

  // Exact Flashcard.tsx stats & queue tracking
  const [initialTotal, setInitialTotal] = useState(0);
  const [stats, setStats] = useState({ learned: 0, rev: 0 });

  // Track struggled cards in this session for 2x drill
  const [struggledCards, setStruggledCards] = useState<Map<string, ReviewCard>>(new Map());
  const struggledCardsRef = useRef<Map<string, ReviewCard>>(new Map());

  // Mouse Shortcut Config & Modal
  const [mouseConfig, setMouseConfig] = useState<MouseShortcutConfig>(loadMouseShortcutConfig);
  const [isShortcutModalOpen, setIsShortcutModalOpen] = useState(false);
  const lastWheelTriggerRef = useRef(0);

  // Audio speech
  const playAudio = useCallback((text: string) => {
    if (!text || typeof window === "undefined") return;
    if (localStorage.getItem("mykaado_flashcard_muted") === "true") return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.rate = 0.9;
    window.speechSynthesis.speak(utterance);
  }, []);

  // Load cards session
  const loadSession = useCallback(async () => {
    if (!deckId) return;
    setIsLoading(true);

    try {
      const d = await db.custom_decks.get(deckId);
      if (!d) {
        navigate("/anki");
        return;
      }
      setDeck(d);

      const allDecksList = await db.custom_decks.toArray();
      setDeckMap(new Map(allDecksList.map((item) => [item.id, item.name])));

      // Read custom study config
      let targetDeckIds: string[] = [];
      const savedConfig = localStorage.getItem("mykaado_custom_study_config");
      let batchLimit = 0;

      if (savedConfig) {
        try {
          const parsed = JSON.parse(savedConfig);
          if (parsed.selectedSubdeckIds && Array.isArray(parsed.selectedSubdeckIds) && parsed.selectedSubdeckIds.length > 0) {
            targetDeckIds = parsed.selectedSubdeckIds;
          }
          if (parsed.studyMode) {
            setStudyMode(parsed.studyMode);
          }
          if (parsed.hideLabel !== undefined) {
            setHideLabel(parsed.hideLabel);
          }
          if (parsed.isBatchEnabled && parsed.batchSize > 0) {
            batchLimit = parsed.batchSize;
            setBatchSize(parsed.batchSize);
          }
        } catch (e) {}
      }

      const batchParam = searchParams.get("batch");
      if (batchParam && parseInt(batchParam, 10) > 0) {
        batchLimit = parseInt(batchParam, 10);
        setBatchSize(batchLimit);
      }

      // If no subdeck IDs in config, get this deck and all its subdecks
      if (targetDeckIds.length === 0) {
        const subdeckList = await db.custom_decks.where("parent_id").equals(deckId).toArray();
        targetDeckIds = [deckId, ...subdeckList.map((s) => s.id)];
      }

      // Load all cards from target deck IDs
      let rawCards = await db.custom_cards.where("deck_id").anyOf(targetDeckIds).toArray();
      
      const effectiveMode = (searchParams.get("mode") as StudyMode) || 
                            (savedConfig ? (() => { try { return JSON.parse(savedConfig).studyMode; } catch { return null; } })() : null) || 
                            studyMode;

      if (effectiveMode === "Kanji") {
        rawCards = rawCards.filter((c) => hasKanji(c.kanji));
      }

      if (rawCards.length === 0) {
        setCards([]);
        setIsLoading(false);
        return;
      }

      const cardIds = rawCards.map((c) => c.id);
      const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
      const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

      const now = new Date();
      const reviewCards: ReviewCard[] = rawCards.map((card) => {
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

      // Thorough shuffle matching Flashcard.tsx
      let shuffled = shuffleArray(reviewCards);

      // Apply batch limit if enabled
      if (batchLimit > 0 && batchLimit < shuffled.length) {
        shuffled = shuffled.slice(0, batchLimit);
      }

      setCards(shuffled);
      setInitialTotal(shuffled.length);
      setCurrentIndex(0);
      setIsFlipped(false);
      setStats({ learned: 0, rev: 0 });
      setTotalReviewed(0);
      setAgainCount(0);
      struggledCardsRef.current = new Map();
      setStruggledCards(new Map());
      setCardStartTime(Date.now());

      if (shuffled.length > 0 && studyMode === "Standard") {
        playAudio(shuffled[0].card.kana || shuffled[0].card.kanji);
      }
    } catch (e) {
      console.error("Error loading custom flashcard session:", e);
    } finally {
      setIsLoading(false);
    }
  }, [deckId, navigate, playAudio, studyMode]);

  useEffect(() => {
    loadSession();
  }, [loadSession]);

  const currentItem = cards[currentIndex];

  // Audio trigger effect based on study mode and flip state
  useEffect(() => {
    if (!currentItem) return;
    const jpAudio = currentItem.card.kana || currentItem.card.kanji;
    if (!jpAudio) return;

    if (!isFlipped) {
      if (studyMode === "Standard") {
        playAudio(jpAudio);
      }
    } else {
      if (studyMode === "Reverse" || studyMode === "Kanji" || studyMode === "Mix") {
        playAudio(jpAudio);
      }
    }
  }, [currentIndex, isFlipped, currentItem, studyMode, playAudio]);

  // Handle rating a card (Exact Flashcard.tsx Loop + History Logging)
  const handleRate = useCallback(
    async (rating: Rating) => {
      if (!currentItem || isRatingRef.current) return;
      isRatingRef.current = true;
      const duration = Date.now() - cardStartTime;
      const now = new Date();

      // Log review into db.history (so it shows in FlashcardHistory!)
      try {
        await db.history.add({
          card_id: currentItem.card.id,
          rating: rating,
          review_duration_ms: duration,
          reviewed_at: now,
        });

        // Update progress in db.progress
        const prevProg = currentItem.progress;
        await db.progress.put({
          card_id: currentItem.card.id,
          type: "custom",
          state: rating === Rating.Easy ? State.Review : State.Learning,
          due: new Date(now.getTime() + 86400000),
          stability: 1,
          difficulty: 5,
          elapsed_days: 0,
          scheduled_days: 1,
          reps: (prevProg.reps || 0) + 1,
          lapses: rating === Rating.Again ? (prevProg.lapses || 0) + 1 : (prevProg.lapses || 0),
          last_review: now,
          unmastered: rating !== Rating.Easy,
        });
      } catch (err) {
        console.error("Failed to record history:", err);
      }

      setTotalReviewed((prev) => prev + 1);

      if (rating !== Rating.Easy) {
        struggledCardsRef.current.set(currentItem.card.id, currentItem);
        setStruggledCards(new Map(struggledCardsRef.current));
      }

      if (rating === Rating.Again) {
        setAgainCount((prev) => prev + 1);
      }

      // Requeue count exactly like Flashcard.tsx:
      // Again = 3x, Hard = 2x, Good = 1x, Easy = 0 (done)
      const requeueCount =
        rating === Rating.Again ? 3 :
        rating === Rating.Hard ? 2 :
        rating === Rating.Good ? 1 : 0;

      // Step 1: Micro fade out (110ms)
      setIsTransitioning(true);

      setTimeout(() => {
        // Step 2: While invisible, reset flip state instantly (0ms)
        setSkipFlipAnimation(true);
        setIsFlipped(false);

        if (requeueCount > 0) {
          setCards((prev) => {
            const newCards = [...prev];
            const remaining = newCards.length - (currentIndex + 1);

            for (let i = 0; i < requeueCount; i++) {
              const minOffset = Math.min(3, remaining + i);
              const maxOffset = remaining + i;
              const offset = minOffset + Math.floor(Math.random() * (maxOffset - minOffset + 1));
              const insertAt = currentIndex + 1 + offset;
              newCards.splice(insertAt, 0, currentItem);
            }
            return newCards;
          });
        }

        setStats((prev) => ({
          learned: prev.learned + 1,
          rev: prev.rev + requeueCount,
        }));

        const nextIndex = currentIndex + 1;
        setCurrentIndex(nextIndex);

        // Step 3: Fade in new card facing front with zero spoiler
        requestAnimationFrame(() => {
          setTimeout(() => {
            setIsTransitioning(false);
            setSkipFlipAnimation(false);
            isRatingRef.current = false;
            setCardStartTime(Date.now());
          }, 30);
        });
      }, 110);
    },
    [cardStartTime, currentIndex, currentItem]
  );

  const flipCard = useCallback(() => {
    if (isTransitioning || isRatingRef.current) return;
    setIsFlipped(true);
  }, [isTransitioning]);

  // Relearn struggled cards (duplicated 2x like in Flashcard.tsx)
  const handleRelearnStruggled = () => {
    const list = Array.from(struggledCards.values());
    if (list.length === 0) return;

    const relearnCards: ReviewCard[] = [];
    list.forEach((c) => {
      relearnCards.push({ ...c });
      relearnCards.push({ ...c });
    });

    const shuffled = shuffleArray(relearnCards);
    setCards(shuffled);
    setInitialTotal(shuffled.length);
    setCurrentIndex(0);
    setStats({ learned: 0, rev: 0 });
    setIsFlipped(false);
    struggledCardsRef.current = new Map();
    setStruggledCards(new Map());
    setCardStartTime(Date.now());

    if (shuffled[0] && studyMode === "Standard") {
      playAudio(shuffled[0].card.kana || shuffled[0].card.kanji);
    }
  };

  // History Shield: Mencegah browser back tak sengaja (misal dari tombol samping mouse / gesture)
  useEffect(() => {
    // Push dummy state agar jika tombol back tertekan, pengguna tidak langsung terlempar keluar
    window.history.pushState({ flashcardShield: true }, "", window.location.href);

    const handlePopState = () => {
      window.history.pushState({ flashcardShield: true }, "", window.location.href);
    };

    // Mencegah navigasi browser saat tombol samping mouse (3 / 4 / 1) dilepas
    const handleGlobalPreventSideNav = (e: MouseEvent | PointerEvent) => {
      if (e.button === 3 || e.button === 4 || e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.addEventListener("popstate", handlePopState);
    window.addEventListener("mouseup", handleGlobalPreventSideNav, { capture: true });
    window.addEventListener("auxclick", handleGlobalPreventSideNav, { capture: true });
    window.addEventListener("pointerup", handleGlobalPreventSideNav, { capture: true });

    return () => {
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("mouseup", handleGlobalPreventSideNav, { capture: true });
      window.removeEventListener("auxclick", handleGlobalPreventSideNav, { capture: true });
      window.removeEventListener("pointerup", handleGlobalPreventSideNav, { capture: true });
    };
  }, []);

  // Keyboard navigation (Space/Enter to flip, 1-4 for ratings)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Cegah navigasi browser back/forward via Alt+Left atau Alt+Right
      if (e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
      }

      if (isShortcutModalOpen || isTransitioning || isRatingRef.current) return;
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;

      const keyInputCode: MouseInputCode = `key:${e.code}`;
      const charInputCode: MouseInputCode = `key:${e.key}`;

      if (
        e.code === "Space" ||
        e.key === "Enter" ||
        (mouseConfig.enabled &&
          (mouseConfig.bindings.flip === keyInputCode ||
            mouseConfig.bindings.flip === charInputCode))
      ) {
        e.preventDefault();
        if (!isFlipped) flipCard();
        return;
      }

      if (isFlipped) {
        if (
          e.key === "1" ||
          (mouseConfig.enabled &&
            (mouseConfig.bindings.again === keyInputCode ||
              mouseConfig.bindings.again === charInputCode))
        ) {
          e.preventDefault();
          handleRate(Rating.Again);
          return;
        }
        if (
          e.key === "2" ||
          (mouseConfig.enabled &&
            (mouseConfig.bindings.hard === keyInputCode ||
              mouseConfig.bindings.hard === charInputCode))
        ) {
          e.preventDefault();
          handleRate(Rating.Hard);
          return;
        }
        if (
          e.key === "3" ||
          (mouseConfig.enabled &&
            (mouseConfig.bindings.good === keyInputCode ||
              mouseConfig.bindings.good === charInputCode))
        ) {
          e.preventDefault();
          handleRate(Rating.Good);
          return;
        }
        if (
          e.key === "4" ||
          (mouseConfig.enabled &&
            (mouseConfig.bindings.easy === keyInputCode ||
              mouseConfig.bindings.easy === charInputCode))
        ) {
          e.preventDefault();
          handleRate(Rating.Easy);
          return;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFlipped, mouseConfig, isShortcutModalOpen, handleRate, flipCard, isTransitioning]);

  // Mouse Shortcut Listener (clicks and wheel)
  useEffect(() => {
    if (!mouseConfig.enabled) return;

    const handleMouseDown = (e: MouseEvent) => {
      if (isShortcutModalOpen || isTransitioning || isRatingRef.current) return;

      // Ignore if clicking on interactive elements
      const target = e.target as HTMLElement | null;
      if (target?.closest("button, a, input, select, textarea, [role='button']")) {
        return;
      }

      let inputCode: MouseInputCode | null = null;
      if (e.button === 0) inputCode = "mouse:left";
      else if (e.button === 1) inputCode = "mouse:middle";
      else if (e.button === 2) inputCode = "mouse:right";
      else if (e.button === 3) inputCode = "mouse:back";
      else if (e.button === 4) inputCode = "mouse:forward";

      if (!inputCode) return;

      // Cegah default browser pada middle click & side buttons (autoscroll / browser back)
      if (e.button === 1 || e.button === 3 || e.button === 4) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (e.button === 2 && mouseConfig.preventContextMenu) {
        e.preventDefault();
      }

      // Action: Balik Kartu (Flip)
      if (!isFlipped && mouseConfig.bindings.flip === inputCode) {
        e.preventDefault();
        flipCard();
        return;
      }

      // Action: Rating respon (saat kartu sudah dibalik)
      if (isFlipped) {
        if (mouseConfig.bindings.again === inputCode) {
          e.preventDefault();
          handleRate(Rating.Again);
          return;
        }
        if (mouseConfig.bindings.hard === inputCode) {
          e.preventDefault();
          handleRate(Rating.Hard);
          return;
        }
        if (mouseConfig.bindings.good === inputCode) {
          e.preventDefault();
          handleRate(Rating.Good);
          return;
        }
        if (mouseConfig.bindings.easy === inputCode) {
          e.preventDefault();
          handleRate(Rating.Easy);
          return;
        }
      }
    };

    // Mencegah browser back / forward navigasi yang dieksekusi browser saat tombol samping dilepas (mouseup/auxclick)
    const handlePreventBrowserNav = (e: MouseEvent | PointerEvent) => {
      if (e.button === 3 || e.button === 4 || e.button === 1) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    const handleWheel = (e: WheelEvent) => {
      if (isShortcutModalOpen || isTransitioning || isRatingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".custom-scrollbar, pre, code")) return;

      const now = Date.now();
      if (now - lastWheelTriggerRef.current < 250) {
        e.preventDefault();
        return;
      }

      const inputCode: MouseInputCode = e.deltaY < 0 ? "mouse:wheelup" : "mouse:wheeldown";

      if (!isFlipped && mouseConfig.bindings.flip === inputCode) {
        e.preventDefault();
        lastWheelTriggerRef.current = now;
        flipCard();
        return;
      }

      if (isFlipped) {
        if (mouseConfig.bindings.again === inputCode) {
          e.preventDefault();
          lastWheelTriggerRef.current = now;
          handleRate(Rating.Again);
          return;
        }
        if (mouseConfig.bindings.hard === inputCode) {
          e.preventDefault();
          lastWheelTriggerRef.current = now;
          handleRate(Rating.Hard);
          return;
        }
        if (mouseConfig.bindings.good === inputCode) {
          e.preventDefault();
          lastWheelTriggerRef.current = now;
          handleRate(Rating.Good);
          return;
        }
        if (mouseConfig.bindings.easy === inputCode) {
          e.preventDefault();
          lastWheelTriggerRef.current = now;
          handleRate(Rating.Easy);
          return;
        }
      }
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (
        mouseConfig.preventContextMenu ||
        Object.values(mouseConfig.bindings).includes("mouse:right")
      ) {
        e.preventDefault();
      }
    };

    window.addEventListener("mousedown", handleMouseDown, { capture: true });
    window.addEventListener("mouseup", handlePreventBrowserNav, { capture: true });
    window.addEventListener("auxclick", handlePreventBrowserNav, { capture: true });
    window.addEventListener("pointerup", handlePreventBrowserNav, { capture: true });
    window.addEventListener("wheel", handleWheel, { passive: false });
    window.addEventListener("contextmenu", handleContextMenu);

    return () => {
      window.removeEventListener("mousedown", handleMouseDown, { capture: true });
      window.removeEventListener("mouseup", handlePreventBrowserNav, { capture: true });
      window.removeEventListener("auxclick", handlePreventBrowserNav, { capture: true });
      window.removeEventListener("pointerup", handlePreventBrowserNav, { capture: true });
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [isFlipped, mouseConfig, isShortcutModalOpen, handleRate, flipCard, isTransitioning]);

  if (isLoading || !deck) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="w-10 h-10 border-4 border-[var(--color-accent)] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm text-[var(--color-text-muted)] font-medium">Menyiapkan kartu...</p>
      </div>
    );
  }

  // No matching cards (e.g. Kanji mode selected on deck with no kanji)
  if (cards.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-md mx-auto text-center px-4 animate-fade-in-up">
        <div className="w-16 h-16 rounded-full bg-amber-100 dark:bg-amber-950/40 border-2 border-[var(--color-border-main)] flex items-center justify-center mb-4 shadow-[2px_2px_0px_var(--color-shadow-main)]">
          <AlertCircle className="w-8 h-8 text-amber-600 dark:text-amber-400" />
        </div>
        <h2 className="text-2xl font-bold mb-2">Tidak Ada Kartu yang Cocok</h2>
        <p className="text-[var(--color-text-muted)] mb-6 text-sm leading-relaxed">
          {studyMode === "Kanji"
            ? "Deck atau subdeck yang dipilih tidak memiliki kosakata yang mengandung huruf Kanji."
            : "Tidak ada kartu yang ditemukan untuk kriteria atau deck yang dipilih."}
        </p>
        <Button
          variant="default"
          onClick={() => navigate("/flashcard/setup?filter=custom")}
          className="py-3 px-6 font-bold shadow-[2px_2px_0px_var(--color-shadow-main)] bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
        >
          Kembali ke Pengaturan Deck
        </Button>
      </div>
    );
  }

  // Completion Screen (matches Flashcard completion UI)
  if (!currentItem || currentIndex >= cards.length) {
    const struggledList = Array.from(struggledCards.values());

    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh] max-w-lg mx-auto text-center px-4 animate-fade-in-up pb-8">
        <div className="text-6xl mb-4">🎉</div>
        <h2 className="text-3xl font-extrabold mb-2">Selesai!</h2>
        <p className="text-[var(--color-text-muted)] mb-6 font-medium">
          Sesi flashcard untuk deck &quot;{deck.name}&quot; telah selesai!
        </p>

        {/* Struggle list box if user failed any cards */}
        {struggledList.length > 0 && (
          <div className="w-full bg-[var(--color-bg-card)] p-5 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[4px_4px_0px_var(--color-shadow-main)] mb-6 text-left">
            <h3 className="text-base font-bold mb-3 border-b-2 border-dashed border-[var(--color-border-main)] pb-2 flex items-center justify-between">
              <span>Kartu yang Perlu Diulang</span>
              <span className="text-xs px-2 py-0.5 rounded bg-rose-500/10 text-rose-500 font-extrabold">
                {struggledList.length} Kotoba
              </span>
            </h3>
            <div className="max-h-[220px] overflow-y-auto custom-scrollbar pr-1 space-y-2 mb-4">
              {struggledList.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between bg-[var(--color-bg-nav)] p-2.5 rounded border border-[var(--color-border-main)]/30 text-xs"
                >
                  <div>
                    <span className="font-bold text-sm jp-text text-[var(--color-text-main)] mr-2">
                      {item.card.kanji}
                    </span>
                    <span className="text-[var(--color-text-muted)] font-mono">
                      ({item.card.kana})
                    </span>
                  </div>
                  <span className="text-[var(--color-text-muted)] font-medium">
                    {item.card.meaning}
                  </span>
                </div>
              ))}
            </div>
            <Button
              variant="default"
              className="w-full py-3 text-sm font-bold bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)]"
              onClick={handleRelearnStruggled}
            >
              Ulangi Kartu yang Sulit Ini (2x Drill) ⚡
            </Button>
          </div>
        )}

        {/* Session Stats */}
        <div className="w-full bg-[var(--color-bg-card)] p-5 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[4px_4px_0px_var(--color-shadow-main)] mb-6">
          <div className="grid grid-cols-2 gap-4 text-center">
            <div>
              <div className="text-xs text-[var(--color-text-muted)] font-semibold">
                Total Direview
              </div>
              <div className="text-2xl font-black text-[var(--color-text-main)] mt-1">
                {totalReviewed}
              </div>
            </div>
            <div>
              <div className="text-xs text-[var(--color-text-muted)] font-semibold">
                Pengulangan (Again)
              </div>
              <div className="text-2xl font-black text-rose-500 mt-1">
                {againCount}
              </div>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 w-full max-w-md">
          <Button
            variant="default"
            className="flex-1 py-4 text-base font-bold shadow-[2px_2px_0px_var(--color-shadow-main)] bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
            onClick={loadSession}
          >
            Ulangi Sesi Ini 🔄
          </Button>

          <Button
            variant="default"
            className="flex-1 py-4 text-base font-bold"
            onClick={() => navigate("/anki")}
          >
            Kembali ke Menu
          </Button>
        </div>
      </div>
    );
  }

  // Active Card Content
  const jpText = currentItem.card.kanji || currentItem.card.kana || "";
  const rawSubKana = currentItem.card.kanji ? currentItem.card.kana : "";
  const subKana = rawSubKana && rawSubKana.trim() !== jpText.trim() ? rawSubKana.trim() : "";
  const meaningText = currentItem.card.meaning || "";

  // Remaining counts for stats header (identical to Flashcard.tsx)
  const remainingInQueue = cards.length - currentIndex;
  const newRemaining = Math.max(0, initialTotal - stats.learned);
  const revRemaining = Math.max(0, remainingInQueue - newRemaining);

  // Card Content Generation based on studyMode (identical to Flashcard.tsx)
  let frontContent = null;
  let backContent = null;

  if (studyMode === "Reverse") {
    frontContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getMeaningFontSizeClass(meaningText)} font-bold leading-snug opacity-90 break-words max-w-2xl px-2`}>
          {meaningText}
        </div>
        {renderData4(currentItem.card.notes)}
      </div>
    );
    backContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getJpFontSizeClass(jpText)} jp-text mb-3 text-center break-words max-w-full px-2`}>
          {renderKanjiWithFadedKana(jpText)}
        </div>
        {subKana && (
          <div className={`${getSecondaryJpFontSizeClass(subKana)} text-[var(--color-text-muted)] mb-2 text-center opacity-75 break-words max-w-full px-2`}>
            {subKana}
          </div>
        )}
        {currentItem.card.romaji && (
          <div className="text-xs sm:text-sm text-[var(--color-text-muted)] font-mono opacity-60">
            {currentItem.card.romaji}
          </div>
        )}
      </div>
    );
  } else if (studyMode === "Kanji") {
    frontContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getJpFontSizeClass(jpText)} jp-text text-center break-words max-w-full px-2`}>
          {renderKanjiWithFadedKana(jpText)}
        </div>
      </div>
    );
    backContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        {subKana && (
          <div className={`${getSecondaryJpFontSizeClass(subKana)} jp-text font-normal mb-3 text-center opacity-75 break-words max-w-full px-2`}>
            {subKana}
          </div>
        )}
        <div className={`${getMeaningFontSizeClass(meaningText)} text-[var(--color-text-main)] mb-1 text-center font-semibold opacity-90 break-words max-w-2xl px-2`}>
          {meaningText}
        </div>
        {renderData4(currentItem.card.notes)}
      </div>
    );
  } else if (studyMode === "Mix") {
    frontContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getJpFontSizeClass(jpText)} jp-text text-center break-words max-w-full px-2`}>
          {renderKanjiWithFadedKana(jpText)}
        </div>
      </div>
    );
    backContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        {subKana && (
          <div className={`${getSecondaryJpFontSizeClass(subKana)} jp-text font-normal mb-3 text-center opacity-75 break-words max-w-full px-2`}>
            {subKana}
          </div>
        )}
        <div className={`${getMeaningFontSizeClass(meaningText)} text-[var(--color-text-main)] mb-1 text-center font-semibold opacity-90 break-words max-w-2xl px-2`}>
          {meaningText}
        </div>
        {renderData4(currentItem.card.notes)}
      </div>
    );
  } else {
    // Standard Mode (JP -> ID)
    frontContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getJpFontSizeClass(jpText)} jp-text text-center break-words max-w-full px-2`}>
          {renderKanjiWithFadedKana(jpText)}
        </div>
        {subKana && (
          <div className={`${getSecondaryJpFontSizeClass(subKana)} text-[var(--color-text-muted)] jp-text font-normal text-center opacity-75 break-words max-w-full px-2 mt-1`}>
            {subKana}
          </div>
        )}
      </div>
    );
    backContent = (
      <div className="w-full flex flex-col items-center justify-center text-center">
        <div className={`${getMeaningFontSizeClass(meaningText)} font-bold mb-2 text-center leading-snug opacity-90 break-words max-w-2xl px-2`}>
          {meaningText}
        </div>
        {currentItem.card.romaji && (
          <div className="text-xs sm:text-sm text-[var(--color-text-muted)] text-center font-mono opacity-65 mb-1.5 break-words">
            {currentItem.card.romaji}
          </div>
        )}
        {renderData4(currentItem.card.notes)}
      </div>
    );
  }

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 flex flex-col items-center -mt-4 sm:-mt-6 pb-6 animate-fade-in-up">
      {/* Stats Header (identical to Flashcard.tsx) */}
      <div className="w-full max-w-[840px] flex justify-between items-center mb-2.5 sm:mb-3 font-semibold text-sm px-1">
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={() => navigate("/anki")}
            className="flex items-center justify-center p-2 rounded-full bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-bg-main)] transition-colors border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] active:translate-y-[1px] active:translate-x-[1px] active:shadow-[0px_0px_0px_var(--color-shadow-main)] mr-1 md:mr-2"
            title="Kembali ke Menu"
          >
            <ArrowLeft className="w-4 h-4 md:w-5 md:h-5" />
          </button>
          <span className="text-[var(--color-fsrs-good)] font-bold text-xs sm:text-sm">
            New: {newRemaining > 0 ? newRemaining : 0}
          </span>
          <span className="text-[var(--color-fsrs-hard)] font-bold text-xs sm:text-sm">
            Learn: {stats.learned}
          </span>
          <span className="text-[var(--color-fsrs-again)] font-bold text-xs sm:text-sm">
            Rev: {revRemaining > 0 ? revRemaining : 0}
          </span>
        </div>

        <div className="flex items-center gap-2">
          {/* Tombol Pengaturan Shortcut Mouse di Header (hanya untuk PC/desktop) */}
          <button
            onClick={() => setIsShortcutModalOpen(true)}
            className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] text-xs font-bold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] transition-colors active:translate-y-[1px] active:translate-x-[1px]"
            title="Pengaturan Shortcut Mouse"
          >
            <Mouse className="w-3.5 h-3.5" />
            <span
              className={`w-2 h-2 rounded-full ${
                mouseConfig.enabled ? "bg-green-500 animate-pulse" : "bg-red-400"
              }`}
            />
            <span>Shortcut</span>
          </button>

          {/* Counter pill */}
          <span
            className="text-[var(--color-text-muted)] bg-[var(--color-bg-nav)] px-2.5 py-1 rounded-full font-mono text-xs border border-[var(--color-border-main)]/20 flex items-center gap-1.5"
            title={batchSize > 0 ? `Sesi Batch: ${batchSize} kartu` : "Sesi Semua Kartu"}
          >
            {batchSize > 0 && (
              <span className="text-[10px] font-bold text-[var(--color-accent)] uppercase">Batch</span>
            )}
            <span>{currentIndex + 1} / {cards.length}</span>
          </span>
        </div>
      </div>

      {/* 3D Flipping Flashcard Area (Zero-spoiler transition) */}
      <div
        className={`relative w-full max-w-[840px] h-[calc(100dvh-220px)] min-h-[340px] max-h-[520px] cursor-pointer transition-all duration-150 ${
          isTransitioning ? "opacity-0 scale-[0.98] pointer-events-none" : "opacity-100 scale-100"
        }`}
        style={{ perspective: "1000px" }}
        onClick={() => !isFlipped && !isTransitioning && flipCard()}
      >
        <div
          className={`w-full h-full absolute ${
            skipFlipAnimation
              ? "transition-none"
              : "transition-transform duration-400 ease-out"
          }`}
          style={{
            transformStyle: "preserve-3d",
            transform: isFlipped ? "rotateY(180deg)" : "rotateY(0deg)",
          }}
        >
          {/* ================= Front Card ================= */}
          <Card
            className="absolute inset-0 w-full h-full flex flex-col p-0 bg-[var(--color-bg-card)] rounded-[1.5rem] sm:rounded-[2rem] border-[length:var(--bw-md)] shadow-[3px_3px_0px_var(--color-shadow-main)] overflow-hidden"
            style={{ backfaceVisibility: "hidden" }}
          >
            {/* Top Badges */}
            <div className="absolute top-3 sm:top-3.5 left-4 right-4 flex justify-between items-center pointer-events-none z-20">
              {!hideLabel ? (
                <div className="px-2.5 sm:px-3 py-1 bg-[var(--color-bg-nav)] text-[10px] sm:text-xs font-bold rounded-full border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] pointer-events-auto flex items-center gap-1.5">
                  <span className="truncate max-w-[180px] sm:max-w-[280px]">
                    {currentItem.card.deck_id !== deck.id && deckMap.has(currentItem.card.deck_id)
                      ? `${deck.name} › ${deckMap.get(currentItem.card.deck_id)}`
                      : deck.name}
                  </span>
                </div>
              ) : (
                <div />
              )}

              {/* Speaker icon on front for Standard mode */}
              {studyMode === "Standard" ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    playAudio(currentItem.card.kana || currentItem.card.kanji);
                  }}
                  className="p-2 rounded-full bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-bg-main)] transition-colors border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] pointer-events-auto"
                  title="Dengarkan pengucapan (R)"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
              ) : (
                <div />
              )}
            </div>

            {/* Front Scroll Area with Centering */}
            <div className="w-full h-full overflow-y-auto custom-scrollbar flex flex-col items-center px-4 sm:px-8 pt-12 pb-14">
              <div className="my-auto w-full flex flex-col items-center justify-center">
                {frontContent}
              </div>
            </div>

            {/* TAP TO FLIP pill */}
            {!isFlipped && (
              <div className="absolute bottom-3 sm:bottom-3.5 left-1/2 -translate-x-1/2 text-xs sm:text-sm font-bold text-[var(--color-text-muted)] animate-pulse bg-[var(--color-bg-nav)] px-3 sm:px-4 py-1.5 rounded-full border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] pointer-events-none z-20">
                TAP TO FLIP
              </div>
            )}
          </Card>

          {/* ================= Back Card ================= */}
          <Card
            className="absolute inset-0 w-full h-full flex flex-col p-0 bg-[var(--color-bg-card)] border-[length:var(--bw-md)] rounded-[1.5rem] sm:rounded-[2rem] shadow-[3px_3px_0px_var(--color-shadow-main)] overflow-hidden"
            style={{ backfaceVisibility: "hidden", transform: "rotateY(180deg)" }}
          >
            {/* Top Badges */}
            <div className="absolute top-3 sm:top-3.5 left-4 right-4 flex justify-between items-center pointer-events-none z-20">
              {!hideLabel ? (
                <div className="px-2.5 sm:px-3 py-1 bg-[var(--color-bg-nav)] text-[10px] sm:text-xs font-bold rounded-full border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] pointer-events-auto flex items-center gap-1.5">
                  <span className="truncate max-w-[180px] sm:max-w-[280px]">
                    {currentItem.card.deck_id !== deck.id && deckMap.has(currentItem.card.deck_id)
                      ? deckMap.get(currentItem.card.deck_id)
                      : (studyMode === "Reverse" ? "Kotoba (JP)" : "Jawaban (Arti)")}
                  </span>
                </div>
              ) : (
                <div />
              )}

              <button
                onClick={(e) => {
                  e.stopPropagation();
                  playAudio(currentItem.card.kana || currentItem.card.kanji);
                }}
                className="p-2 rounded-full bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-bg-main)] transition-colors border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] pointer-events-auto"
                title="Dengarkan pengucapan (R)"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>

            <div className="w-full h-full overflow-y-auto custom-scrollbar flex flex-col items-center px-4 sm:px-8 py-5 sm:py-6 pt-12">
              <div className="my-auto w-full flex flex-col items-center justify-center">
                {backContent}
              </div>
            </div>
          </Card>
        </div>
      </div>

      {/* Action Rating Buttons (Exact Flashcard.tsx Buttons) */}
      <div
        className={`mt-3 sm:mt-4 w-full max-w-[840px] flex gap-2 sm:gap-3 transition-all duration-300 ${
          isFlipped
            ? "opacity-100 translate-y-0"
            : "opacity-0 translate-y-4 pointer-events-none"
        }`}
      >
        <button
          onClick={() => handleRate(Rating.Again)}
          className="flex-1 py-2 sm:py-2.5 md:py-3.5 rounded-[var(--radius-sm)] font-extrabold text-sm sm:text-base md:text-xl border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] sm:shadow-[3px_3px_0px_var(--color-shadow-main)] transition-transform active:translate-y-[2px] active:translate-x-[2px] active:shadow-[0px_0px_0px_var(--color-shadow-main)] bg-[#FF7B72] text-[#111]"
        >
          AGAIN <span className="block text-[10px] sm:text-xs font-bold opacity-80 mt-0.5">3x</span>
        </button>

        <button
          onClick={() => handleRate(Rating.Hard)}
          className="flex-1 py-2 sm:py-2.5 md:py-3.5 rounded-[var(--radius-sm)] font-extrabold text-sm sm:text-base md:text-xl border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] sm:shadow-[3px_3px_0px_var(--color-shadow-main)] transition-transform active:translate-y-[2px] active:translate-x-[2px] active:shadow-[0px_0px_0px_var(--color-shadow-main)] bg-[#F0A07B] text-[#111]"
        >
          HARD <span className="block text-[10px] sm:text-xs font-bold opacity-80 mt-0.5">2x</span>
        </button>

        <button
          onClick={() => handleRate(Rating.Good)}
          className="flex-1 py-2 sm:py-2.5 md:py-3.5 rounded-[var(--radius-sm)] font-extrabold text-sm sm:text-base md:text-xl border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] sm:shadow-[3px_3px_0px_var(--color-shadow-main)] transition-transform active:translate-y-[2px] active:translate-x-[2px] active:shadow-[0px_0px_0px_var(--color-shadow-main)] bg-[#79BFF8] text-[#111]"
        >
          GOOD <span className="block text-[10px] sm:text-xs font-bold opacity-80 mt-0.5">1x</span>
        </button>

        <button
          onClick={() => handleRate(Rating.Easy)}
          className="flex-1 py-2 sm:py-2.5 md:py-3.5 rounded-[var(--radius-sm)] font-extrabold text-sm sm:text-base md:text-xl border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] sm:shadow-[3px_3px_0px_var(--color-shadow-main)] transition-transform active:translate-y-[2px] active:translate-x-[2px] active:shadow-[0px_0px_0px_var(--color-shadow-main)] bg-[#7CE38B] text-[#111]"
        >
          EASY <span className="block text-[10px] sm:text-xs font-bold opacity-80 mt-0.5">✓</span>
        </button>
      </div>

      {/* Mouse Shortcut Floating Widget */}
      <MouseShortcutWidget
        config={mouseConfig}
        onToggleEnabled={() => {
          const next = { ...mouseConfig, enabled: !mouseConfig.enabled };
          setMouseConfig(next);
          saveMouseShortcutConfig(next);
        }}
        onOpenSettings={() => setIsShortcutModalOpen(true)}
      />

      {/* Mouse Shortcut Settings Modal */}
      <MouseShortcutModal
        isOpen={isShortcutModalOpen}
        onClose={() => setIsShortcutModalOpen(false)}
        config={mouseConfig}
        onChangeConfig={(newCfg) => setMouseConfig(newCfg)}
      />
    </div>
  );
}
