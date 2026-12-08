import { useState, useEffect, useMemo, Suspense } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { Modal } from "@/components/ui/modal";
import {
  Play,
  Settings,
  Shuffle,
  ChevronDown,
  ChevronLeft,
  SlidersHorizontal,
} from "lucide-react";
import {
  BUNPOU_SOURCES,
  fetchSelectedDecks,
  fetchBunpouExampleCards,
  type DeckSource,
} from "@/lib/data-loader";
import { db } from "@/lib/db";
import { syncManager } from "@/lib/sync";
import { cn } from "@/lib/utils";

const BUNPOU_SETUP_STORAGE_KEY = "mykaado_bunpou_flashcard_setup";

export default function BunpouFlashcardSetupPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center h-[60vh] font-bold">Memuat...</div>}>
      <BunpouFlashcardSetupContent />
    </Suspense>
  );
}

function BunpouFlashcardSetupContent() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const rawSource = searchParams.get("source");
  const preselectChapter = searchParams.get("chapter");

  const activeTab: "minna" | "irodori" = rawSource === "irodori" ? "irodori" : "minna";

  const [contentMode, setContentMode] = useState<"examples" | "patterns">(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BUNPOU_SETUP_STORAGE_KEY) || "{}");
      if (saved.contentMode === "patterns" || saved.contentMode === "examples") {
        return saved.contentMode;
      }
    } catch {}
    return "examples";
  });

  const [studyMode, setStudyMode] = useState<"Standard" | "Reverse">(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BUNPOU_SETUP_STORAGE_KEY) || "{}");
      if (saved.studyMode === "Reverse" || saved.studyMode === "Standard") {
        return saved.studyMode;
      }
    } catch {}
    return "Standard";
  });

  const [hideLabel, setHideLabel] = useState<boolean>(false);
  const [isBatchEnabled, setIsBatchEnabled] = useState<boolean>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BUNPOU_SETUP_STORAGE_KEY) || "{}");
      if (typeof saved.isBatchEnabled === "boolean") return saved.isBatchEnabled;
    } catch {}
    return false;
  });
  const [batchSize, setBatchSize] = useState<number>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(BUNPOU_SETUP_STORAGE_KEY) || "{}");
      if (typeof saved.batchSize === "number" && saved.batchSize > 0) return saved.batchSize;
    } catch {}
    return 20;
  });

  const [selectedDecks, setSelectedDecks] = useState<string[]>(() => {
    if (preselectChapter && (preselectChapter.startsWith("bp_minna_") || preselectChapter.startsWith("bp_irodori_"))) {
      return [preselectChapter];
    }
    try {
      const saved = JSON.parse(localStorage.getItem(BUNPOU_SETUP_STORAGE_KEY) || "{}");
      if (Array.isArray(saved.selectedDecks)) return saved.selectedDecks;
    } catch {}
    return [];
  });

  const [stats, setStats] = useState({ total: 0, learning: 0 });
  const [historyCount, setHistoryCount] = useState<number>(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isHiddenMenuOpen, setIsHiddenMenuOpen] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // Drag to select state
  const [isDragging, setIsDragging] = useState(false);
  const [dragAction, setDragAction] = useState<"select" | "deselect">("select");
  const [draggedSet, setDraggedSet] = useState<Set<string>>(new Set());

  // Apply chapter preselect if URL query changes
  useEffect(() => {
    if (preselectChapter && (preselectChapter.startsWith("bp_minna_") || preselectChapter.startsWith("bp_irodori_"))) {
      setSelectedDecks((prev) => (prev.includes(preselectChapter) ? prev : [preselectChapter]));
    }
  }, [preselectChapter]);

  // Persist setup state
  useEffect(() => {
    try {
      localStorage.setItem(
        BUNPOU_SETUP_STORAGE_KEY,
        JSON.stringify({
          contentMode,
          studyMode,
          hideLabel,
          isBatchEnabled,
          batchSize,
          selectedDecks,
        })
      );
    } catch {}
  }, [contentMode, studyMode, hideLabel, isBatchEnabled, batchSize, selectedDecks]);

  // Strictly Minna & Irodori only
  const activeSources = useMemo<DeckSource[]>(() => {
    if (activeTab === "irodori") {
      return BUNPOU_SOURCES.filter((s) => s.id.startsWith("bunpou_irodori"));
    }
    return BUNPOU_SOURCES.filter((s) => s.id === "bunpou_minna");
  }, [activeTab]);

  const activeChapterIds = useMemo(() => {
    return new Set(activeSources.flatMap((s) => s.chapters.map((c) => c.id)));
  }, [activeSources]);

  const activeSelectedDecks = useMemo(() => {
    return selectedDecks.filter((id) => activeChapterIds.has(id));
  }, [selectedDecks, activeChapterIds]);

  // Ensure db.bunpou is loaded and calculate stats
  useEffect(() => {
    let cancelled = false;
    async function loadStats() {
      if ((await db.bunpou.count()) === 0) {
        setIsLoadingData(true);
        try {
          await syncManager.pullBunpou();
        } finally {
          if (!cancelled) setIsLoadingData(false);
        }
      }

      if (activeSelectedDecks.length === 0) {
        if (!cancelled) setStats({ total: 0, learning: 0 });
      } else {
        const cards =
          contentMode === "examples"
            ? await fetchBunpouExampleCards(activeSelectedDecks)
            : await fetchSelectedDecks(activeSelectedDecks);

        const total = cards.length;
        try {
          const ids = cards.map((c: any) => c.id);
          const chunkSize = 300;
          const progressList: any[] = [];
          for (let i = 0; i < ids.length; i += chunkSize) {
            const sub = await db.progress.where("card_id").anyOf(ids.slice(i, i + chunkSize)).toArray();
            progressList.push(...sub);
          }
          const progressMap = new Map(progressList.map((p) => [p.card_id, p]));
          const now = new Date();
          let learning = 0;
          for (const card of cards) {
            const p = progressMap.get(card.id);
            if (!p || new Date(p.due) <= now) learning++;
          }
          if (!cancelled) setStats({ total, learning });
        } catch {
          if (!cancelled) setStats({ total, learning: total });
        }
      }

      try {
        const histories = await db.history.toArray();
        const uniqueHistory = new Set(
          histories
            .filter((h) => {
              const r = Number(h.rating);
              return r === 1 || r === 2 || r === 3;
            })
            .map((h) => h.card_id)
        );
        if (!cancelled) setHistoryCount(uniqueHistory.size);
      } catch {}
    }

    void loadStats();
    return () => {
      cancelled = true;
    };
  }, [activeSelectedDecks, contentMode]);

  // Quick Select Helpers
  const selectRange = (start: number, end: number) => {
    if (activeSources.length === 0) return;
    const ids = activeSources[0].chapters.slice(start - 1, end).map((c) => c.id);
    setSelectedDecks((prev) => [...new Set([...prev, ...ids])]);
  };

  const selectSource = (sourceId: string) => {
    const src = activeSources.find((s) => s.id === sourceId);
    if (!src) return;
    const ids = src.chapters.map((c) => c.id);
    setSelectedDecks((prev) => [...new Set([...prev, ...ids])]);
  };

  const selectAll = () => {
    const allIds = activeSources.flatMap((s) => s.chapters.map((c) => c.id));
    setSelectedDecks((prev) => [...new Set([...prev, ...allIds])]);
  };

  const clearSelection = () => {
    setSelectedDecks((prev) => prev.filter((id) => !activeChapterIds.has(id)));
  };

  const toggleDeck = (id: string) => {
    setSelectedDecks((prev) => (prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]));
  };

  // Drag-to-select handlers
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    const btn = target.closest("[data-chapter-id]") as HTMLElement | null;
    if (btn) {
      const id = btn.getAttribute("data-chapter-id")!;
      const isSelected = selectedDecks.includes(id);
      setIsDragging(true);
      setDragAction(isSelected ? "deselect" : "select");
      toggleDeck(id);
      setDraggedSet(new Set([id]));
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el) return;
    const btn = el.closest("[data-chapter-id]") as HTMLElement | null;
    if (btn) {
      const id = btn.getAttribute("data-chapter-id")!;
      if (!draggedSet.has(id)) {
        setDraggedSet((prev) => new Set(prev).add(id));
        if (dragAction === "select") {
          setSelectedDecks((prev) => (prev.includes(id) ? prev : [...prev, id]));
        } else {
          setSelectedDecks((prev) => prev.filter((d) => d !== id));
        }
      }
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    setIsDragging(false);
    setDraggedSet(new Set());
    if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    }
  };

  const handleStartSession = () => {
    if (activeSelectedDecks.length === 0) return;

    localStorage.removeItem("mykaado_custom_cards");
    const config = {
      selectedDecks: activeSelectedDecks,
      grades: [1, 2, 3],
      levels: ["ALL"],
      studyMode,
      hideLabel,
      isBatchEnabled,
      batchSize: isBatchEnabled ? batchSize : 0,
      bunpouContentMode: contentMode,
      returnPath: `/bunpou/flashcard?source=${activeTab}`,
    };

    localStorage.setItem("mykaado_flashcard_config", JSON.stringify(config));
    navigate("/flashcard");
  };

  const settingsContent = (
    <>
      {/* Content Mode */}
      <div>
        <h3 className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-3">
          MATERI BUNPOU
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <Toggle
            pressed={contentMode === "examples"}
            onPressedChange={() => setContentMode("examples")}
            className="flex flex-col py-2.5 h-auto gap-0.5"
          >
            <span className="font-bold text-xs">Kalimat Contoh</span>
            <span className="text-[10px] opacity-80">JP ↔ ID</span>
          </Toggle>
          <Toggle
            pressed={contentMode === "patterns"}
            onPressedChange={() => setContentMode("patterns")}
            className="flex flex-col py-2.5 h-auto gap-0.5"
          >
            <span className="font-bold text-xs">Pola &amp; Rumus</span>
            <span className="text-[10px] opacity-80">Tata Bahasa</span>
          </Toggle>
        </div>
      </div>

      {/* Study Mode */}
      <div>
        <h3 className="text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-3">
          MODE BELAJAR
        </h3>
        <div className="grid grid-cols-2 gap-2">
          <Toggle
            pressed={studyMode === "Standard"}
            onPressedChange={() => setStudyMode("Standard")}
            className="flex flex-col py-2.5 h-auto gap-0.5"
          >
            <span className="font-bold text-sm">JP あ - ID</span>
            <span className="text-[10px] opacity-80">STANDARD</span>
          </Toggle>
          <Toggle
            pressed={studyMode === "Reverse"}
            onPressedChange={() => setStudyMode("Reverse")}
            className="flex flex-col py-2.5 h-auto gap-0.5"
          >
            <span className="font-bold text-sm">ID - JP</span>
            <span className="text-[10px] opacity-80">REVERSE</span>
          </Toggle>
        </div>
      </div>

      {/* Collapsible Batch Toggle */}
      <div className="border-t border-dashed border-[var(--color-border-main)]/30 pt-3">
        <button
          type="button"
          onClick={() => setIsHiddenMenuOpen(!isHiddenMenuOpen)}
          className="w-full flex items-center justify-between text-xs font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] py-1 transition-colors"
        >
          <span className="flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Opsi batch</span>
            {isBatchEnabled && batchSize > 0 && (
              <span className="ml-1 px-1.5 py-0.5 rounded bg-[var(--color-accent)] text-[var(--color-btn-text)] text-[10px] font-extrabold">
                {batchSize} kartu
              </span>
            )}
          </span>
          <ChevronDown className={cn("w-3.5 h-3.5 transition-transform duration-200", isHiddenMenuOpen && "rotate-180")} />
        </button>

        {isHiddenMenuOpen && (
          <div className="mt-3 p-3 rounded-[var(--radius-sm)] border-[1px] border-dashed border-[var(--color-border-main)]/40 bg-[var(--color-bg-nav)]/40 space-y-2.5 animate-fade-in">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--color-text-main)]">Aktifkan Batas Batch</span>
              <input
                type="checkbox"
                checked={isBatchEnabled}
                onChange={(e) => setIsBatchEnabled(e.target.checked)}
                className="w-4 h-4 cursor-pointer accent-[var(--color-accent)]"
              />
            </div>
            {isBatchEnabled && (
              <div className="space-y-2 pt-1">
                <div className="flex flex-wrap gap-1">
                  {[10, 20, 30, 50].map((size) => (
                    <Button
                      key={size}
                      size="sm"
                      variant={batchSize === size ? "primary" : "default"}
                      onClick={() => setBatchSize(size)}
                      className="text-xs px-2.5 h-7"
                    >
                      {size}
                    </Button>
                  ))}
                </div>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={batchSize}
                  onChange={(e) => setBatchSize(Math.max(1, parseInt(e.target.value, 10) || 1))}
                  className="w-full px-2.5 py-1.5 text-xs font-bold rounded-[var(--radius-sm)] border border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-[var(--color-text-main)]"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );

  return (
    <div className="max-w-[1200px] mx-auto px-4 pb-28 lg:pb-12 pt-4">
      {/* Top Bar: Back + Book Switcher (Minna & Irodori only) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div className="flex items-center gap-3">
          <Link to="/bunpou">
            <Button variant="default" size="sm" className="h-9 px-3">
              <ChevronLeft className="w-4 h-4 mr-1" /> Daftar Bunpou
            </Button>
          </Link>
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold leading-tight">Flashcard Bunpou</h1>
            <p className="text-xs text-[var(--color-text-muted)] font-medium">
              Latih kalimat contoh atau pola tata bahasa Minna &amp; Irodori
            </p>
          </div>
        </div>

        <div className="flex bg-[var(--color-bg-card)] rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] p-1 shadow-[2px_2px_0px_var(--color-shadow-main)] self-start sm:self-auto">
          {(["minna", "irodori"] as const).map((tab) => (
            <Link
              key={tab}
              to={`/bunpou/flashcard?source=${tab}`}
              className={`px-5 py-1.5 rounded-[var(--radius-sm)] font-bold text-sm transition-colors ${
                activeTab === tab
                  ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
                  : "hover:bg-[var(--color-bg-nav)] text-[var(--color-text-muted)]"
              }`}
            >
              {tab === "minna" ? "Minna" : "Irodori"}
            </Link>
          ))}
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left Column: Control Panel (Desktop) */}
        <div className="hidden lg:flex w-[340px] flex-col gap-6 shrink-0">
          <Card className="p-5 flex flex-col gap-6">{settingsContent}</Card>

          <Button
            variant="primary"
            size="lg"
            className="w-full text-lg h-14 font-extrabold shadow-[2px_2px_0px_var(--color-shadow-main)]"
            disabled={activeSelectedDecks.length === 0 || stats.total === 0}
            onClick={handleStartSession}
          >
            START SESSION {isBatchEnabled && batchSize > 0 ? `(${batchSize})` : ""}{" "}
            <Play className="w-5 h-5 ml-2 fill-current" />
          </Button>
        </div>

        {/* Right Column: Stats & Library Select */}
        <div className="flex-1 flex flex-col gap-6">
          <Card className="flex flex-wrap sm:flex-nowrap items-center p-2 sm:p-4 gap-y-2 sm:gap-y-0 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-main)] shadow-sm">
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0">
              <div className="text-xl sm:text-2xl font-extrabold">{activeSelectedDecks.length}</div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Decks</div>
            </div>
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0 border-t-0 sm:border-t-0">
              <div className="text-xl sm:text-2xl font-extrabold">
                {isLoadingData ? "..." : stats.total === 0 ? "--" : stats.total}
              </div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Total</div>
            </div>
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0">
              <div className="text-xl sm:text-2xl font-extrabold text-[var(--color-fsrs-again)]">
                {stats.total === 0 ? "0" : stats.learning}
              </div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Learn</div>
            </div>
            <Link
              to="/flashcard/history"
              className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center justify-center text-center py-1 sm:py-0 hover:text-[var(--color-accent)] transition-colors"
            >
              <div className="text-xl sm:text-2xl font-extrabold">{historyCount}</div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">History</div>
            </Link>
          </Card>

          <Card className="p-4 sm:p-5 flex-1 flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">Library Select</h2>
                <div className="px-2 py-0.5 bg-[var(--color-bg-nav)] rounded-full text-[10px] font-bold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
                  {activeSelectedDecks.length} Selected
                </div>
              </div>

              {isBatchEnabled && batchSize > 0 && (
                <button
                  type="button"
                  onClick={() => setIsSettingsOpen(true)}
                  className="lg:hidden flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-nav)] text-[var(--color-text-main)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Batch: {batchSize}</span>
                </button>
              )}
            </div>

            {activeTab === "minna" && (
              <div className="flex flex-wrap gap-1.5 mb-4">
                <Button variant="default" size="sm" onClick={() => selectRange(1, 10)}>1-10</Button>
                <Button variant="default" size="sm" onClick={() => selectRange(11, 25)}>11-25</Button>
                <Button variant="default" size="sm" onClick={() => selectRange(1, 25)}>1-25</Button>
                <Button variant="default" size="sm" onClick={() => selectRange(26, 37)}>26-37</Button>
                <Button variant="default" size="sm" onClick={() => selectRange(38, 50)}>38-50</Button>
                <Button variant="default" size="sm" onClick={selectAll}>All Minna</Button>
                <Button variant="default" size="sm" onClick={clearSelection} className="text-[var(--color-fsrs-again)] !border-[var(--color-fsrs-again)]">Clear</Button>
              </div>
            )}

            {activeTab === "irodori" && (
              <div className="flex flex-wrap gap-1.5 mb-4">
                <Button variant="default" size="sm" onClick={() => selectSource("bunpou_irodori_a1")}>Irodori A1</Button>
                <Button variant="default" size="sm" onClick={() => selectSource("bunpou_irodori_a2_1")}>Irodori A2-1</Button>
                <Button variant="default" size="sm" onClick={() => selectSource("bunpou_irodori_a2_2")}>Irodori A2-2</Button>
                <Button variant="default" size="sm" onClick={selectAll}>All Irodori</Button>
                <Button variant="default" size="sm" onClick={clearSelection} className="text-[var(--color-fsrs-again)] !border-[var(--color-fsrs-again)]">Clear</Button>
              </div>
            )}

            <div
              className="pb-4 touch-pan-y select-none"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              {activeSources.map((source) => (
                <div key={source.id} className="mb-6 last:mb-0">
                  {activeSources.length > 1 && (
                    <div className="flex items-center gap-4 mb-3">
                      <div className="h-px bg-[var(--color-border-main)] flex-1"></div>
                      <span className="font-bold text-xs uppercase text-[var(--color-text-muted)] tracking-wider">
                        {source.title}
                      </span>
                      <div className="h-px bg-[var(--color-border-main)] flex-1"></div>
                    </div>
                  )}
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2">
                    {source.chapters.map((chapter) => {
                      const isSelected = selectedDecks.includes(chapter.id);
                      return (
                        <button
                          key={chapter.id}
                          data-chapter-id={chapter.id}
                          title={chapter.label}
                          className={cn(
                            "h-9 px-2 rounded-[var(--radius-sm)] border-[1px] border-solid text-center font-bold text-xs transition-all flex items-center justify-center truncate",
                            isSelected
                              ? "bg-[var(--color-text-main)] border-[var(--color-border-main)] text-[var(--color-bg-main)] shadow-[1px_1px_0px_var(--color-shadow-main)] -translate-y-0.5"
                              : "bg-[var(--color-bg-card)] border-[var(--color-border-main)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                          )}
                        >
                          <span className="truncate">{chapter.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>

      {/* Mobile Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 p-3 bg-[var(--color-bg-main)] border-t-[length:var(--bw-md)] border-solid border-[var(--color-border-main)] flex gap-2 lg:hidden z-50 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <Button
          variant="default"
          className="flex-none px-3.5 h-14 bg-[var(--color-bg-card)] flex flex-col items-center justify-center gap-0.5 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]"
          onClick={() => setIsSettingsOpen(true)}
          title="Pengaturan Mode & Batch"
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px] font-extrabold uppercase font-mono text-[var(--color-text-main)]">
            {studyMode === "Reverse" ? "ID-JP" : "JP-ID"}
          </span>
        </Button>
        <Button
          variant="primary"
          className="flex-1 h-14 text-base sm:text-lg font-extrabold shadow-[2px_2px_0px_var(--color-shadow-main)]"
          disabled={activeSelectedDecks.length === 0 || stats.total === 0}
          onClick={handleStartSession}
        >
          START SESSION {isBatchEnabled && batchSize > 0 ? `(${batchSize})` : ""}{" "}
          <Play className="w-5 h-5 ml-1.5 fill-current" />
        </Button>
      </div>

      {/* Mobile Settings Modal */}
      <Modal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} title="Pengaturan Bunpou Flashcard">
        <div className="flex flex-col gap-6 pb-4">{settingsContent}</div>
      </Modal>
    </div>
  );
}
