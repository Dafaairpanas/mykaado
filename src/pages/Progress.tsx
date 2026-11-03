import { useState, useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Search,
  RotateCcw,
  BookOpen,
  CheckSquare,
  Square,
  Play,
  Award,
  Sparkles,
  TrendingUp,
  Layers,
  CheckCircle2,
  AlertCircle,
  HelpCircle,
  Filter,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { db } from "@/lib/db";
import { fetchAllCardsMap } from "@/lib/data-loader";
import { matchesJapaneseSearch } from "@/lib/japanese-search";
import { cn } from "@/lib/utils";

interface ProgressItem {
  card_id: string;
  cardData: any;
  source: "minna" | "irodori" | "n3" | "kanji" | "custom";
  sourceName: string;
  type: "kotoba" | "kanji" | "custom";
  priority: number;
  lastRating: number; // 1=Again, 2=Hard, 3=Good, 4=Easy
  lastReviewedAt: Date;
  againCount: number;
  hardCount: number;
  goodCount: number;
  easyCount: number;
  totalReviews: number;
  isMastered: boolean;
  hasStruggled: boolean;
}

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

function formatRelativeTime(dateInput: Date | string | number): string {
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return "-";
  const diffSec = Math.floor((Date.now() - d.getTime()) / 1000);
  if (diffSec < 60) return "Baru saja";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m lalu`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour}j lalu`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay < 7) return `${diffDay}h lalu`;
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

export default function ProgressPage() {
  const navigate = useNavigate();
  const [items, setItems] = useState<ProgressItem[]>([]);
  const [totalLibraryCount, setTotalLibraryCount] = useState<number>(0);
  const [isLoading, setIsLoading] = useState(true);

  // Filters
  const [selectedSource, setSelectedSource] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<string>("all");
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Multi-Selection
  const [selectedCards, setSelectedCards] = useState<Set<string>>(new Set());

  // Load Data
  const loadData = async () => {
    setIsLoading(true);
    try {
      const cardMap = await fetchAllCardsMap();

      // Load custom cards and custom decks
      const customDecks = await db.custom_decks.toArray();
      const customDeckMap = new Map(customDecks.map((d) => [d.id, d.name]));

      const customCards = await db.custom_cards.toArray();
      customCards.forEach((c) => {
        const deckName = customDeckMap.get(c.deck_id) || "Custom";
        cardMap.set(c.id, {
          id: c.id,
          deck_id: c.deck_id,
          kanji: c.kanji,
          kana: c.kana,
          romaji: c.romaji || "",
          meaning: c.meaning,
          chapter: deckName,
          source: "custom",
          level: "-",
          priority: 1,
          type: "custom",
          notes: c.notes,
        });
      });

      setTotalLibraryCount(cardMap.size);

      // Fetch histories and progress from IndexedDB
      const histories = await db.history.toArray();
      const progressList = await db.progress.toArray();

      const progressMap = new Map(progressList.map((p) => [p.card_id, p]));
      const historyByCard = new Map<string, any[]>();

      histories.forEach((h) => {
        if (!h.card_id) return;
        if (!historyByCard.has(h.card_id)) historyByCard.set(h.card_id, []);
        historyByCard.get(h.card_id)!.push(h);
      });

      // All reviewed card IDs
      const allReviewedCardIds = new Set<string>([
        ...Array.from(historyByCard.keys()),
        ...progressList.filter((p) => p.reps > 0 || (p.lapses || 0) > 0).map((p) => p.card_id),
      ]);

      const progressItems: ProgressItem[] = [];

      allReviewedCardIds.forEach((cardId) => {
        const cardHistories = historyByCard.get(cardId) || [];
        const progress = progressMap.get(cardId);

        cardHistories.sort(
          (a, b) => new Date(a.reviewed_at).getTime() - new Date(b.reviewed_at).getTime()
        );

        let againCount = 0;
        let hardCount = 0;
        let goodCount = 0;
        let easyCount = 0;

        cardHistories.forEach((h) => {
          const r = Number(h.rating);
          if (r === 1 || h.rating === "Again") againCount++;
          else if (r === 2 || h.rating === "Hard") hardCount++;
          else if (r === 3 || h.rating === "Good") goodCount++;
          else if (r === 4 || h.rating === "Easy") easyCount++;
        });

        const lastLog = cardHistories.length > 0 ? cardHistories[cardHistories.length - 1] : null;
        const lastRating = lastLog
          ? Number(lastLog.rating)
          : progress && progress.unmastered === false
          ? 4
          : 3;
        const lastReviewedAt = lastLog
          ? new Date(lastLog.reviewed_at)
          : progress?.last_review
          ? new Date(progress.last_review)
          : new Date();

        const cardData = cardMap.get(cardId) || {
          id: cardId,
          kanji: cardId,
          kana: "",
          meaning: "Kotoba " + cardId,
          chapter: "-",
          level: "-",
          priority: 1,
        };

        // Determine Source
        let source: ProgressItem["source"] = "minna";
        let sourceName = "Minna no Nihongo";
        if (cardData.source === "custom" || cardId.startsWith("card-") || cardData.deck_id || cardId.startsWith("ssw_") || cardId === "kj_sswpm" || cardData.chapter?.toLowerCase().includes("ssw")) {
          source = "custom";
          sourceName = cardData.chapter || "Custom";
        } else if (cardId.startsWith("ir_") || cardData.chapter?.toLowerCase().includes("irodori")) {
          source = "irodori";
          sourceName = "Irodori";
        } else if (cardId.startsWith("n3_") || cardData.chapter === "Sou N3") {
          source = "n3";
          sourceName = "Sou Matome N3";
        } else if (cardId.startsWith("kj_") || "onyomi" in cardData) {
          source = "kanji";
          sourceName = "Kanji";
        }

        // Determine Priority
        const priority = Number(
          cardData.priority || cardData.importinity || cardData.importantity || 1
        );

        // Determine Type
        const type: ProgressItem["type"] =
          source === "custom" ? "custom" : "onyomi" in cardData ? "kanji" : "kotoba";

        // Mastered definition: Last rating is Easy (4) and progress is not unmastered
        const isMastered = lastRating === 4 && progress?.unmastered !== true;
        const hasStruggled = againCount > 0 || hardCount > 0 || goodCount > 0 || Boolean(progress?.unmastered);

        progressItems.push({
          card_id: cardId,
          cardData,
          source,
          sourceName,
          type,
          priority,
          lastRating,
          lastReviewedAt,
          againCount,
          hardCount,
          goodCount,
          easyCount,
          totalReviews: cardHistories.length || progress?.reps || 1,
          isMastered,
          hasStruggled,
        });
      });

      // Sort newest reviewed first
      progressItems.sort((a, b) => b.lastReviewedAt.getTime() - a.lastReviewedAt.getTime());
      setItems(progressItems);
    } catch (e) {
      console.error("Failed to load progress data:", e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // --- Aggregate Statistics ---
  const stats = useMemo(() => {
    const totalReviewed = items.length;
    const masteredCount = items.filter((i) => i.isMastered).length;
    const struggledCount = items.filter((i) => !i.isMastered).length;
    const struggledThenMasteredCount = items.filter((i) => i.isMastered && i.hasStruggled).length;

    // Percentages
    const masteredPctReviewed = totalReviewed > 0 ? ((masteredCount / totalReviewed) * 100).toFixed(1) : "0.0";
    const masteredPctLibrary = totalLibraryCount > 0 ? ((masteredCount / totalLibraryCount) * 100).toFixed(1) : "0.0";
    const reviewedPctLibrary = totalLibraryCount > 0 ? ((totalReviewed / totalLibraryCount) * 100).toFixed(1) : "0.0";

    // Breakdown per source
    const sources = ["minna", "irodori", "n3", "kanji", "custom"] as const;
    const sourceBreakdown = sources.map((s) => {
      const sourceItems = items.filter((i) => i.source === s);
      const sReviewed = sourceItems.length;
      const sMastered = sourceItems.filter((i) => i.isMastered).length;
      const sPct = sReviewed > 0 ? Math.round((sMastered / sReviewed) * 100) : 0;
      const label =
        s === "minna"
          ? "Minna"
          : s === "irodori"
          ? "Irodori"
          : s === "n3"
          ? "Sou N3"
          : s === "kanji"
          ? "Kanji"
          : "Custom";
      return { id: s, label, total: sReviewed, mastered: sMastered, pct: sPct };
    });

    return {
      totalReviewed,
      masteredCount,
      struggledCount,
      struggledThenMasteredCount,
      masteredPctReviewed,
      masteredPctLibrary,
      reviewedPctLibrary,
      sourceBreakdown,
    };
  }, [items, totalLibraryCount]);

  // --- Filtered Items ---
  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      // Source filter
      if (selectedSource !== "all" && item.source !== selectedSource) return false;

      // Type filter
      if (selectedType === "kotoba" && item.type !== "kotoba" && item.type !== "custom") return false;
      if (selectedType === "kanji" && item.type !== "kanji") return false;

      // Priority filter
      if (selectedPriority !== "all" && String(item.priority) !== selectedPriority) return false;

      // Status filter
      if (selectedStatus === "mastered" && !item.isMastered) return false;
      if (selectedStatus === "struggled" && !item.hasStruggled) return false;
      if (selectedStatus === "again" && item.lastRating !== 1) return false;
      if (selectedStatus === "hard" && item.lastRating !== 2) return false;
      if (selectedStatus === "good" && item.lastRating !== 3) return false;

      // Search Query
      if (searchQuery.trim() && !matchesJapaneseSearch(item.cardData, searchQuery)) {
        return false;
      }

      return true;
    });
  }, [items, selectedSource, selectedType, selectedPriority, selectedStatus, searchQuery]);

  // --- Actions ---
  const toggleSelectCard = (id: string) => {
    setSelectedCards((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => {
    setSelectedCards(new Set(filteredItems.map((i) => i.card_id)));
  };

  const clearSelection = () => {
    setSelectedCards(new Set());
  };

  const handlePracticeCards = (targetIds?: string[]) => {
    const ids = targetIds || Array.from(selectedCards);
    if (ids.length === 0) return;

    localStorage.setItem("mykaado_custom_cards", JSON.stringify(ids));
    const practiceConfig = {
      selectedDecks: [],
      grades: [1, 2, 3],
      levels: ["ALL"],
      studyMode: "Standard",
      hideLabel: false,
      batchSize: 0,
    };
    localStorage.setItem("mykaado_flashcard_config", JSON.stringify(practiceConfig));
    navigate("/flashcard");
  };

  const handleResetCard = async (cardId: string) => {
    if (!window.confirm("Reset progress hafalan untuk kartu ini?")) return;
    await db.progress.where("card_id").equals(cardId).delete();
    await db.history.where("card_id").equals(cardId).delete();
    setItems((prev) => prev.filter((i) => i.card_id !== cardId));
    setSelectedCards((prev) => {
      const next = new Set(prev);
      next.delete(cardId);
      return next;
    });
  };

  const handleResetSelected = async () => {
    if (selectedCards.size === 0) return;
    if (!window.confirm(`Reset progress untuk ${selectedCards.size} kartu terpilih?`)) return;

    const ids = Array.from(selectedCards);
    await db.progress.where("card_id").anyOf(ids).delete();
    await db.history.where("card_id").anyOf(ids).delete();

    setItems((prev) => prev.filter((i) => !selectedCards.has(i.card_id)));
    setSelectedCards(new Set());
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 pb-24">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" /> Kembali ke Dashboard
          </Link>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight flex items-center gap-2.5">
            <TrendingUp className="w-7 h-7 text-[var(--color-accent)]" /> Progress & Tingkat Penguasaan
          </h1>
          <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">
            Pantau persentase kotoba yang telah di-review <strong>Easy (Hafal Mantap)</strong>, kartu yang pernah kesulitan, dan riwayat belajar lengkap.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={loadData}
            className="text-xs font-bold"
            title="Refresh Data"
          >
            <RotateCcw className="w-3.5 h-3.5 mr-1" /> Refresh
          </Button>
          <Link to="/flashcard/setup">
            <Button variant="primary" size="sm" className="text-xs font-bold shadow-sm">
              <Play className="w-3.5 h-3.5 mr-1 fill-current" /> Mulai Flashcard
            </Button>
          </Link>
        </div>
      </div>

      {/* Top Mastery Overview Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 mb-6">
        {/* Total Reviewed */}
        <Card className="p-4 flex flex-col justify-between shadow-sm border-[length:var(--bw-sm)]">
          <div className="text-[11px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1">
            <BookOpen className="w-3.5 h-3.5 text-blue-500" /> Total Dipelajari
          </div>
          <div className="my-2">
            <div className="text-2xl sm:text-3xl font-black">{stats.totalReviewed}</div>
            <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
              dari {totalLibraryCount} kartu ({stats.reviewedPctLibrary}%)
            </div>
          </div>
          <div className="w-full bg-[var(--color-bg-nav)] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-blue-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Number(stats.reviewedPctLibrary))}%` }}
            />
          </div>
        </Card>

        {/* Mastered (Easy) */}
        <Card className="p-4 flex flex-col justify-between shadow-sm border-[length:var(--bw-sm)] bg-emerald-500/5">
          <div className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
            <Award className="w-3.5 h-3.5" /> Mastered (Easy)
          </div>
          <div className="my-2">
            <div className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
              {stats.masteredCount}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
              <strong>{stats.masteredPctReviewed}%</strong> dari yang dipelajari
            </div>
          </div>
          <div className="w-full bg-[var(--color-bg-nav)] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-emerald-500 h-full rounded-full transition-all duration-500"
              style={{ width: `${Math.min(100, Number(stats.masteredPctReviewed))}%` }}
            />
          </div>
        </Card>

        {/* Struggled Cards */}
        <Card className="p-4 flex flex-col justify-between shadow-sm border-[length:var(--bw-sm)]">
          <div className="text-[11px] font-bold text-[var(--color-fsrs-again)] uppercase tracking-wider flex items-center gap-1">
            <AlertCircle className="w-3.5 h-3.5" /> Perlu Diulang
          </div>
          <div className="my-2">
            <div className="text-2xl sm:text-3xl font-black text-[var(--color-fsrs-again)]">
              {stats.struggledCount}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
              pernah Again / Hard / Good
            </div>
          </div>
          <div className="w-full bg-[var(--color-bg-nav)] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-[var(--color-fsrs-again)] h-full rounded-full transition-all duration-500"
              style={{
                width: `${
                  stats.totalReviewed > 0 ? (stats.struggledCount / stats.totalReviewed) * 100 : 0
                }%`,
              }}
            />
          </div>
        </Card>

        {/* Struggled then Mastered */}
        <Card className="p-4 flex flex-col justify-between shadow-sm border-[length:var(--bw-sm)]">
          <div className="text-[11px] font-bold text-amber-500 uppercase tracking-wider flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5" /> Sukses Dilalui
          </div>
          <div className="my-2">
            <div className="text-2xl sm:text-3xl font-black text-amber-600 dark:text-amber-400">
              {stats.struggledThenMasteredCount}
            </div>
            <div className="text-[11px] text-[var(--color-text-muted)] font-mono mt-0.5">
              pernah sulit tapi kini Easy!
            </div>
          </div>
          <div className="w-full bg-[var(--color-bg-nav)] h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-amber-500 h-full rounded-full transition-all duration-500"
              style={{
                width: `${
                  stats.masteredCount > 0 ? (stats.struggledThenMasteredCount / stats.masteredCount) * 100 : 0
                }%`,
              }}
            />
          </div>
        </Card>
      </div>

      {/* Source Breakdown Bar */}
      <Card className="p-4 mb-6 shadow-sm border-[length:var(--bw-sm)]">
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-3 flex items-center justify-between">
          <span>Progres per Kategori Materi (Klik untuk Filter)</span>
          <span className="text-[10px] font-mono normal-case">
            Filter aktif: <strong>{selectedSource.toUpperCase()}</strong>
          </span>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
          {stats.sourceBreakdown.map((sb) => {
            const isSelected = selectedSource === sb.id;
            return (
              <button
                key={sb.id}
                onClick={() => setSelectedSource(selectedSource === sb.id ? "all" : sb.id)}
                className={cn(
                  "p-2.5 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid text-left transition-all",
                  isSelected
                    ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]"
                    : "bg-[var(--color-bg-card)] text-[var(--color-text-main)] border-[var(--color-border-main)] hover:bg-[var(--color-bg-nav)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                )}
              >
                <div className="font-extrabold text-xs truncate">{sb.label}</div>
                <div className="flex items-baseline justify-between mt-1 text-[11px] font-mono">
                  <span>{sb.mastered}/{sb.total}</span>
                  <span className={cn("font-bold", isSelected ? "text-[var(--color-accent)]" : "text-emerald-500")}>
                    {sb.pct}%
                  </span>
                </div>
                <div className="w-full bg-black/10 dark:bg-white/10 h-1 rounded-full overflow-hidden mt-1.5">
                  <div
                    className={cn("h-full rounded-full", isSelected ? "bg-[var(--color-accent)]" : "bg-emerald-500")}
                    style={{ width: `${sb.pct}%` }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Filter and Search Bar */}
      <Card className="p-4 mb-4 shadow-sm border-[length:var(--bw-sm)]">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search Box */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari kanji, kana, romaji, atau arti..."
              className="w-full pl-9 pr-3 py-2 rounded-[var(--radius-sm)] border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
            />
          </div>

          {/* Filters Selectors */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-2.5 py-2 rounded-[var(--radius-sm)] border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-bold"
            >
              <option value="all">Semua Status</option>
              <option value="mastered">⭐ Mastered (Easy)</option>
              <option value="struggled">🔄 Pernah Sulit</option>
              <option value="again">⚠️ Terakhir: Again (Lupa)</option>
              <option value="hard">Terakhir: Hard (Sulit)</option>
              <option value="good">Terakhir: Good (Bisa)</option>
            </select>

            {/* Type Filter */}
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value)}
              className="px-2.5 py-2 rounded-[var(--radius-sm)] border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-bold"
            >
              <option value="all">Semua Tipe</option>
              <option value="kotoba">Kotoba Saja</option>
              <option value="kanji">Kanji Saja</option>
            </select>

            {/* Priority Filter */}
            <select
              value={selectedPriority}
              onChange={(e) => setSelectedPriority(e.target.value)}
              className="px-2.5 py-2 rounded-[var(--radius-sm)] border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-bold"
            >
              <option value="all">Semua Priority</option>
              <option value="1">Priority 1 (Wajib)</option>
              <option value="2">Priority 2 (Reff)</option>
              <option value="3">Priority 3 (Ekstra)</option>
            </select>

            {(selectedSource !== "all" ||
              selectedType !== "all" ||
              selectedPriority !== "all" ||
              selectedStatus !== "all" ||
              searchQuery.trim()) && (
              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  setSelectedSource("all");
                  setSelectedType("all");
                  setSelectedPriority("all");
                  setSelectedStatus("all");
                  setSearchQuery("");
                }}
                className="text-xs font-bold h-8 text-[var(--color-fsrs-again)]"
              >
                Reset Filter
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Batch Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3 px-1 text-xs font-bold">
        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            onClick={selectedCards.size === filteredItems.length ? clearSelection : selectAll}
            className="h-8 text-xs font-bold"
          >
            {selectedCards.size === filteredItems.length && filteredItems.length > 0 ? (
              <CheckSquare className="w-3.5 h-3.5 mr-1 text-[var(--color-accent)]" />
            ) : (
              <Square className="w-3.5 h-3.5 mr-1" />
            )}
            {selectedCards.size === filteredItems.length && filteredItems.length > 0
              ? "Batal Pilih"
              : "Pilih Semua"}
          </Button>

          <span className="text-[var(--color-text-muted)] font-mono">
            {selectedCards.size} dari {filteredItems.length} kartu terpilih
          </span>
        </div>

        {selectedCards.size > 0 && (
          <div className="flex items-center gap-2">
            <Button
              variant="default"
              size="sm"
              onClick={handleResetSelected}
              className="h-8 text-xs font-bold text-rose-500 hover:bg-rose-500/10"
            >
              <Trash2 className="w-3.5 h-3.5 mr-1" /> Reset Terpilih
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => handlePracticeCards()}
              className="h-8 text-xs font-extrabold shadow-sm"
            >
              <Play className="w-3.5 h-3.5 mr-1 fill-current" /> Latihan Kartu Terpilih ({selectedCards.size})
            </Button>
          </div>
        )}
      </div>

      {/* Cards List */}
      {isLoading ? (
        <Card className="p-12 text-center text-sm font-bold shadow-sm">
          Memuat data progres & riwayat...
        </Card>
      ) : filteredItems.length === 0 ? (
        <Card className="p-12 text-center shadow-sm flex flex-col items-center justify-center gap-3">
          <Layers className="w-12 h-12 text-[var(--color-text-muted)] opacity-40" />
          <h3 className="font-extrabold text-base">Tidak ada kartu yang cocok</h3>
          <p className="text-xs text-[var(--color-text-muted)] max-w-sm">
            {items.length === 0
              ? "Belum ada kartu yang pernah direview di flashcard. Mulai belajar flashcard untuk melihat progres hafalan Anda di sini!"
              : "Tidak ada kartu yang sesuai dengan filter atau kata kunci pencarian Anda."}
          </p>
          {items.length === 0 && (
            <Link to="/flashcard/setup">
              <Button variant="primary" className="font-bold text-xs mt-2">
                <Play className="w-3.5 h-3.5 mr-1 fill-current" /> Mulai Flashcard Sekarang
              </Button>
            </Link>
          )}
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filteredItems.map((item) => {
            const isSelected = selectedCards.has(item.card_id);
            const jpText = item.cardData.title || item.cardData.kanji || item.cardData.kana;
            const subKana =
              item.cardData.kanji && item.cardData.kana && item.cardData.kanji !== item.cardData.kana
                ? item.cardData.kana
                : "";

            return (
              <div
                key={item.card_id}
                onClick={() => toggleSelectCard(item.card_id)}
                className={cn(
                  "p-3.5 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-[1px_1px_0px_var(--color-shadow-main)]",
                  isSelected
                    ? "bg-[var(--color-bg-nav)] border-[var(--color-text-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]"
                    : "bg-[var(--color-bg-card)] border-[var(--color-border-main)] hover:bg-[var(--color-bg-nav)]/60"
                )}
              >
                {/* Left: Checkbox & Word Info */}
                <div className="flex items-start gap-3 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSelectCard(item.card_id);
                    }}
                    className="mt-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
                  >
                    {isSelected ? (
                      <CheckSquare className="w-4 h-4 text-[var(--color-accent)]" />
                    ) : (
                      <Square className="w-4 h-4" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className="font-bold jp-text text-base sm:text-lg text-[var(--color-text-main)] leading-snug">
                        {renderKanjiWithFadedKana(jpText)}
                      </span>
                      {subKana && (
                        <span className="text-xs text-[var(--color-text-muted)] font-mono">
                          ({subKana})
                        </span>
                      )}
                      {item.cardData.romaji && (
                        <span className="text-[11px] text-[var(--color-text-muted)] font-mono opacity-70">
                          {item.cardData.romaji}
                        </span>
                      )}
                    </div>

                    <div className="text-xs sm:text-sm font-semibold text-[var(--color-text-main)] leading-snug break-words">
                      {item.cardData.meaning}
                    </div>

                    {/* Metadata Badges */}
                    <div className="flex items-center gap-1.5 flex-wrap mt-2 text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]/30 text-[var(--color-text-muted)]">
                        {item.cardData.chapter || item.sourceName}
                      </span>
                      {item.priority && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]/30 text-[var(--color-text-muted)] font-mono">
                          P{item.priority}
                        </span>
                      )}
                      {item.cardData.level && item.cardData.level !== "-" && (
                        <span className="px-1.5 py-0.5 rounded bg-[var(--color-accent)]/20 text-[var(--color-accent-text)] font-mono">
                          {item.cardData.level}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Right: Review Status & Actions */}
                <div
                  className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center gap-2 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[var(--color-border-main)]/20"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center gap-1.5">
                    {item.isMastered ? (
                      <span className="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                        <Award className="w-3 h-3" /> Easy (Mastered)
                      </span>
                    ) : item.lastRating === 1 ? (
                      <span className="px-2 py-1 rounded-full text-[11px] font-extrabold bg-rose-500/15 text-rose-600 border border-rose-500/30">
                        Again (Perlu Diulang)
                      </span>
                    ) : item.lastRating === 2 ? (
                      <span className="px-2 py-1 rounded-full text-[11px] font-extrabold bg-amber-500/15 text-amber-600 border border-amber-500/30">
                        Hard (Sulit)
                      </span>
                    ) : (
                      <span className="px-2 py-1 rounded-full text-[11px] font-extrabold bg-blue-500/15 text-blue-600 border border-blue-500/30">
                        Good (Bisa)
                      </span>
                    )}

                    {item.isMastered && item.hasStruggled && (
                      <span
                        className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-600 border border-amber-500/30"
                        title="Kartu ini pernah dinilai Again/Hard/Good sebelum akhirnya berhasil Easy"
                      >
                        Pernah Sulit
                      </span>
                    )}
                  </div>

                  {/* History Review Log Breakdown Pill */}
                  <div className="flex items-center gap-1 text-[10px] font-mono font-bold text-[var(--color-text-muted)] bg-[var(--color-bg-nav)] px-2 py-0.5 rounded border border-[var(--color-border-main)]/20">
                    <span className="text-rose-500" title="Again reps">A:{item.againCount}</span>
                    <span>•</span>
                    <span className="text-amber-500" title="Hard reps">H:{item.hardCount}</span>
                    <span>•</span>
                    <span className="text-blue-500" title="Good reps">G:{item.goodCount}</span>
                    <span>•</span>
                    <span className="text-emerald-500" title="Easy reps">E:{item.easyCount}</span>
                  </div>

                  {/* Timestamp & Single Action */}
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] text-[var(--color-text-muted)] font-mono">
                      {formatRelativeTime(item.lastReviewedAt)}
                    </span>
                    <button
                      onClick={() => handlePracticeCards([item.card_id])}
                      className="p-1 hover:bg-[var(--color-bg-nav)] rounded text-[var(--color-accent)] font-bold text-xs"
                      title="Latihan kartu ini sekarang"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>
                    <button
                      onClick={() => handleResetCard(item.card_id)}
                      className="p-1 hover:bg-rose-500/10 rounded text-[var(--color-text-muted)] hover:text-rose-500"
                      title="Reset progress kartu ini"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

