import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { db } from "@/lib/db";
import { AnkiEngine, formatInterval } from "@/lib/anki-engine";
import { parseImportText, parseImportJson, exportDeckToTxt, exportDeckToJson, downloadFile } from "@/lib/anki-import";
import { kanaToRomaji } from "@/lib/romaji";
import type { CustomDeck, CustomCard, FSRSProgress } from "@/types";
import { State } from "ts-fsrs";
import {
  ArrowLeft,
  Plus,
  Upload,
  Download,
  Play,
  Search,
  Volume2,
  Trash2,
  Edit2,
  RotateCcw,
  Sparkles,
  AlertCircle,
  FileText,
  FolderPlus,
  FolderInput,
  Folder,
  Layers,
  ChevronRight
} from "lucide-react";

const DECK_COLORS = [
  "#10b981", // Emerald
  "#3b82f6", // Blue
  "#8b5cf6", // Purple
  "#ec4899", // Pink
  "#f59e0b", // Amber
  "#ef4444", // Red
  "#06b6d4", // Cyan
  "#64748b", // Slate
];

function getShortSubdeckName(name: string): string {
  // If format is "Hari 1: Bab 1...", extract "Hari 1"
  if (name.includes(":")) {
    const part = name.split(":")[0].trim();
    if (part.length <= 16) return part;
  }
  if (name.includes(" - ")) {
    const part = name.split(" - ")[0].trim();
    if (part.length <= 16) return part;
  }
  if (name.length > 16) {
    return name.slice(0, 14) + "…";
  }
  return name;
}

export default function AnkiDeckDetail() {
  const { deckId } = useParams<{ deckId: string }>();
  const navigate = useNavigate();

  const [deck, setDeck] = useState<CustomDeck | null>(null);
  const [parentDeck, setParentDeck] = useState<CustomDeck | null>(null);
  const [subdecks, setSubdecks] = useState<CustomDeck[]>([]);
  const [allDecksMap, setAllDecksMap] = useState<Map<string, CustomDeck>>(new Map());

  const [cards, setCards] = useState<CustomCard[]>([]);
  const [progressMap, setProgressMap] = useState<Map<string, FSRSProgress>>(new Map());
  const [isLoading, setIsLoading] = useState(true);

  // Subdeck Filter Tab: "all" (combined), "direct" (only this deck), or specific subdeck id
  const [subdeckFilter, setSubdeckFilter] = useState<string>("all");

  // Search & Filter
  const [searchQuery, setSearchQuery] = useState("");
  const [filterState, setFilterState] = useState<"all" | "due" | "new" | "learning" | "review">("all");

  // Modals: Add Card
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [addCardTargetDeckId, setAddCardTargetDeckId] = useState<string>("");
  const [newKanji, setNewKanji] = useState("");
  const [newKana, setNewKana] = useState("");
  const [newMeaning, setNewMeaning] = useState("");
  const [newRomaji, setNewRomaji] = useState("");
  const [newNotes, setNewNotes] = useState("");

  // Modals: Edit Card
  const [editingCard, setEditingCard] = useState<CustomCard | null>(null);
  const [editKanji, setEditKanji] = useState("");
  const [editKana, setEditKana] = useState("");
  const [editMeaning, setEditMeaning] = useState("");
  const [editRomaji, setEditRomaji] = useState("");
  const [editNotes, setEditNotes] = useState("");

  // Modals: Move Card
  const [movingCard, setMovingCard] = useState<CustomCard | null>(null);
  const [targetMoveDeckId, setTargetMoveDeckId] = useState<string>("");

  // Modals: Create Subdeck
  const [isCreateSubdeckModalOpen, setIsCreateSubdeckModalOpen] = useState(false);
  const [newSubdeckName, setNewSubdeckName] = useState("");
  const [newSubdeckDesc, setNewSubdeckDesc] = useState("");
  const [newSubdeckColor, setNewSubdeckColor] = useState(DECK_COLORS[1]);

  // Parse multi-subdeck names from input (separated by semicolon, comma, or newline)
  const parsedCreateSubdeckNames = useMemo(() => {
    return newSubdeckName
      .split(/[;\n,]/)
      .map((s: string) => s.trim())
      .filter((s: string) => s.length > 0);
  }, [newSubdeckName]);

  // Modals: Import
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importTargetDeckId, setImportTargetDeckId] = useState<string>("");
  const [importContent, setImportContent] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  // Modals: Delete Card
  const [deletingCard, setDeletingCard] = useState<CustomCard | null>(null);

  const loadData = useCallback(async () => {
    if (!deckId) return;
    setIsLoading(true);
    try {
      const currentDeck = await db.custom_decks.get(deckId);
      if (!currentDeck) {
        navigate("/anki");
        return;
      }
      setDeck(currentDeck);

      // Load parent deck if this is a subdeck
      if (currentDeck.parent_id) {
        const pDeck = await db.custom_decks.get(currentDeck.parent_id);
        setParentDeck(pDeck || null);
      } else {
        setParentDeck(null);
      }

      // Load child subdecks
      const childSubdecks = await db.custom_decks.where("parent_id").equals(deckId).toArray();
      setSubdecks(childSubdecks);

      // Map of all decks for easy lookup
      const allDecks = await db.custom_decks.toArray();
      setAllDecksMap(new Map(allDecks.map((d) => [d.id, d])));

      // Load cards from this deck and all its descendant subdecks
      const descendantIds = await AnkiEngine.getAllDescendantDeckIds(deckId);
      const allDeckCards = await db.custom_cards.where("deck_id").anyOf(descendantIds).toArray();
      setCards(allDeckCards);

      const cardIds = allDeckCards.map((c) => c.id);
      const progressList = await db.progress.where("card_id").anyOf(cardIds).toArray();
      setProgressMap(new Map(progressList.map((p) => [p.card_id, p])));
    } catch (e) {
      console.error("Failed to load deck data:", e);
    } finally {
      setIsLoading(false);
    }
  }, [deckId, navigate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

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

  // Filter cards by selected subdeck first
  const cardsInSelectedSubdeck = useMemo(() => {
    if (!deck) return [];
    if (subdeckFilter === "all") {
      return cards;
    }
    if (subdeckFilter === "direct") {
      return cards.filter((c) => c.deck_id === deck.id);
    }
    return cards.filter((c) => c.deck_id === subdeckFilter);
  }, [cards, deck, subdeckFilter]);

  // Filtered cards by search & state
  const filteredCards = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    const now = new Date();

    return cardsInSelectedSubdeck.filter((card) => {
      // Search match
      const matchSearch =
        !q ||
        card.kanji.toLowerCase().includes(q) ||
        card.kana.toLowerCase().includes(q) ||
        (card.romaji && card.romaji.toLowerCase().includes(q)) ||
        card.meaning.toLowerCase().includes(q) ||
        (card.notes && card.notes.toLowerCase().includes(q));

      if (!matchSearch) return false;

      const p = progressMap.get(card.id);
      const state = p ? p.state : State.New;
      const isDue = p ? new Date(p.due) <= now : true;

      if (filterState === "due") return isDue;
      if (filterState === "new") return state === State.New;
      if (filterState === "learning") return state === State.Learning || state === State.Relearning;
      if (filterState === "review") return state === State.Review;

      return true;
    });
  }, [cardsInSelectedSubdeck, searchQuery, filterState, progressMap]);

  // Statistics for currently selected subdeck scope
  const stats = useMemo(() => {
    const now = new Date();
    let newCount = 0;
    let learningCount = 0;
    let reviewCount = 0;
    let dueCount = 0;

    for (const card of cardsInSelectedSubdeck) {
      const p = progressMap.get(card.id);
      if (!p || p.state === State.New) {
        newCount++;
        dueCount++;
      } else if (p.state === State.Learning || p.state === State.Relearning) {
        learningCount++;
        if (new Date(p.due) <= now) dueCount++;
      } else if (p.state === State.Review) {
        reviewCount++;
        if (new Date(p.due) <= now) dueCount++;
      }
    }

    return { total: cardsInSelectedSubdeck.length, newCount, learningCount, reviewCount, dueCount };
  }, [cardsInSelectedSubdeck, progressMap]);

  // Create Subdeck Handler (Supports batch subdecks via semicolon, comma, or newline)
  const handleCreateSubdeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deck || parsedCreateSubdeckNames.length === 0) return;

    const now = new Date();
    const startColorIdx = DECK_COLORS.indexOf(newSubdeckColor) >= 0 ? DECK_COLORS.indexOf(newSubdeckColor) : 1;

    const newSubs: CustomDeck[] = parsedCreateSubdeckNames.map((name: string, idx: number) => ({
      id: `deck-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      name,
      description: parsedCreateSubdeckNames.length === 1 ? (newSubdeckDesc.trim() || undefined) : undefined,
      color: DECK_COLORS[(startColorIdx + idx) % DECK_COLORS.length],
      parent_id: deck.id,
      created_at: new Date(now.getTime() + idx * 15),
      updated_at: new Date(now.getTime() + idx * 15),
    }));

    await db.custom_decks.bulkAdd(newSubs);
    setIsCreateSubdeckModalOpen(false);
    setNewSubdeckName("");
    setNewSubdeckDesc("");
    if (newSubs.length === 1) {
      setSubdeckFilter(newSubs[0].id); // automatically switch to newly created subdeck
    }
    await loadData();
  };

  // Add Card Handler
  const handleAddCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deck || !newMeaning.trim()) return;

    const targetDeck = addCardTargetDeckId || (subdeckFilter !== "all" ? subdeckFilter : deck.id);

    const kanjiVal = newKanji.trim() || newKana.trim();
    const kanaVal = newKana.trim() || newKanji.trim();
    const romajiVal = newRomaji.trim() || kanaToRomaji(kanaVal);

    const now = new Date();
    const newCard: CustomCard = {
      id: `card-${targetDeck}-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
      deck_id: targetDeck,
      kanji: kanjiVal,
      kana: kanaVal,
      romaji: romajiVal,
      meaning: newMeaning.trim(),
      notes: newNotes.trim() || undefined,
      created_at: now,
      updated_at: now,
    };

    await db.custom_cards.add(newCard);
    setIsAddModalOpen(false);
    setNewKanji("");
    setNewKana("");
    setNewRomaji("");
    setNewMeaning("");
    setNewNotes("");
    await loadData();
  };

  // Edit Card Handler
  const handleEditCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCard || !editMeaning.trim()) return;

    const kanjiVal = editKanji.trim() || editKana.trim();
    const kanaVal = editKana.trim() || editKanji.trim();
    const romajiVal = editRomaji.trim() || kanaToRomaji(kanaVal);

    await db.custom_cards.update(editingCard.id, {
      kanji: kanjiVal,
      kana: kanaVal,
      romaji: romajiVal,
      meaning: editMeaning.trim(),
      notes: editNotes.trim() || undefined,
      updated_at: new Date(),
    });

    setEditingCard(null);
    await loadData();
  };

  // Move Card Handler
  const handleMoveCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!movingCard || !targetMoveDeckId) return;

    await db.custom_cards.update(movingCard.id, {
      deck_id: targetMoveDeckId,
      updated_at: new Date(),
    });

    setMovingCard(null);
    await loadData();
  };

  // Delete Card Handler
  const handleDeleteCard = async () => {
    if (!deletingCard) return;
    await db.transaction("rw", db.custom_cards, db.progress, db.history, async () => {
      await db.custom_cards.delete(deletingCard.id);
      await db.progress.delete(deletingCard.id);
      await db.history.where("card_id").equals(deletingCard.id).delete();
    });
    setDeletingCard(null);
    await loadData();
  };

  // Reset Single Card Progress
  const handleResetCardProgress = async (cardId: string) => {
    await AnkiEngine.resetCardProgress(cardId);
    await loadData();
  };

  // Import to this deck
  const handleImportToDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deck) return;
    setImportError(null);
    setImportSuccess(null);

    const defaultTargetDeck = importTargetDeckId || (subdeckFilter !== "all" && subdeckFilter !== "direct" ? subdeckFilter : deck.id);

    const trimmed = importContent.trim();
    if (!trimmed) {
      setImportError("Masukkan teks kotoba atau unggah file terlebih dahulu.");
      return;
    }

    try {
      let parsedItems: any[] = [];
      if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        const res = parseImportJson(trimmed);
        if (res.errors.length > 0 && res.cards.length === 0) throw new Error(res.errors[0].reason);
        parsedItems = res.cards;
      } else {
        const res = parseImportText(trimmed);
        if (res.cards.length === 0 && res.errors.length > 0) throw new Error(res.errors[0].reason);
        parsedItems = res.cards;
      }

      if (parsedItems.length === 0) {
        throw new Error("Tidak ada kotoba yang valid. Gunakan format: kanji;kana;arti");
      }

      const now = new Date();

      // Check if any parsed cards have a subdeck specified (# Subdeck or inline Subdeck;kanji;...)
      const hasSubdecksInCards = parsedItems.some((item) => !!item.subdeck);
      const subdeckNameToId = new Map<string, string>();

      if (hasSubdecksInCards) {
        // Find existing subdecks under this deck
        const existingSubdecks = await db.custom_decks.where("parent_id").equals(deck.id).toArray();
        for (const s of existingSubdecks) {
          subdeckNameToId.set(s.name.toLowerCase().trim(), s.id);
        }

        // Get unique subdeck names from import items in order of appearance
        const uniqueNames: string[] = [];
        parsedItems.forEach((i) => {
          if (i.subdeck) {
            const clean = i.subdeck.trim();
            if (clean && !uniqueNames.includes(clean)) {
              uniqueNames.push(clean);
            }
          }
        });

        let colorIdx = existingSubdecks.length;
        for (const subName of uniqueNames) {
          const key = subName.toLowerCase().trim();
          if (!subdeckNameToId.has(key)) {
            const newSubId = `deck-${Date.now()}-${colorIdx}-${Math.random().toString(36).substring(2, 6)}`;
            const newSub: CustomDeck = {
              id: newSubId,
              name: subName,
              color: DECK_COLORS[colorIdx % DECK_COLORS.length],
              parent_id: deck.id,
              created_at: new Date(now.getTime() + colorIdx * 15),
              updated_at: new Date(now.getTime() + colorIdx * 15),
            };
            await db.custom_decks.add(newSub);
            subdeckNameToId.set(key, newSubId);
            colorIdx++;
          }
        }
      }

      const customCards: CustomCard[] = parsedItems.map((item, idx) => {
        let cardDeckId = defaultTargetDeck;
        if (item.subdeck) {
          const matchedId = subdeckNameToId.get(item.subdeck.toLowerCase().trim());
          if (matchedId) cardDeckId = matchedId;
        }

        return {
          id: `card-${cardDeckId}-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          deck_id: cardDeckId,
          kanji: item.kanji,
          kana: item.kana,
          romaji: item.romaji,
          meaning: item.meaning,
          notes: item.notes,
          created_at: now,
          updated_at: now,
        };
      });

      await db.custom_cards.bulkAdd(customCards);
      const msg = hasSubdecksInCards
        ? `Berhasil menambahkan ${customCards.length} kotoba ke ${subdeckNameToId.size} subdeck!`
        : `Berhasil menambahkan ${customCards.length} kotoba ke deck!`;

      setImportSuccess(msg);
      setTimeout(() => {
        setIsImportModalOpen(false);
        setImportContent("");
        setImportSuccess(null);
        loadData();
      }, 1000);
    } catch (err: any) {
      setImportError(err.message || "Gagal mengimpor kotoba.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      setImportContent((event.target?.result as string) || "");
    };
    reader.readAsText(file);
  };

  const handleExportTxt = () => {
    if (!deck) return;
    const txt = exportDeckToTxt(cardsInSelectedSubdeck);
    const suffix = subdeckFilter === "all" ? "_all" : `_${subdeckFilter}`;
    downloadFile(txt, `${deck.name.replace(/[^a-zA-Z0-9_\u4E00-\u9FAF]/g, "_")}${suffix}.txt`, "text/plain");
  };

  const handleExportJson = () => {
    if (!deck) return;
    const json = exportDeckToJson(deck, cardsInSelectedSubdeck);
    const suffix = subdeckFilter === "all" ? "_all" : `_${subdeckFilter}`;
    downloadFile(json, `${deck.name.replace(/[^a-zA-Z0-9_\u4E00-\u9FAF]/g, "_")}${suffix}.json`, "application/json");
  };

  // Study target deck ID: if a specific subdeck is selected in tab, study that subdeck; otherwise study deck
  const activeStudyDeckId = subdeckFilter !== "all" && subdeckFilter !== "direct" ? subdeckFilter : deck?.id;

  if (isLoading || !deck) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <div className="w-10 h-10 border-4 border-[var(--color-accent)] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm text-[var(--color-text-muted)] font-medium">Memuat data deck...</p>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-4 sm:py-6 animate-fade-in-up">
      {/* Deck Header Card (Compact & Efficient) */}
      <Card className="p-4 sm:p-5 mb-3.5 border-[length:var(--bw-md)] border-solid border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] bg-[var(--color-bg-card)]">
        {/* Breadcrumb line inside header */}
        <div className="flex items-center justify-between gap-2 mb-3 pb-2.5 border-b border-[var(--color-border-main)]/20 text-xs">
          <div className="flex items-center gap-1.5 font-bold text-[var(--color-text-muted)] flex-wrap">
            <Link
              to="/anki"
              className="inline-flex items-center gap-1 hover:text-[var(--color-text-main)] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Semua Deck</span>
            </Link>

            {parentDeck && (
              <>
                <ChevronRight className="w-3 h-3 opacity-40" />
                <Link
                  to={`/anki/${parentDeck.id}`}
                  className="hover:text-[var(--color-text-main)] transition-colors flex items-center gap-1"
                >
                  <span
                    className="w-2 h-2 rounded-full inline-block"
                    style={{ backgroundColor: parentDeck.color || "var(--color-accent)" }}
                  />
                  <span>{parentDeck.name}</span>
                </Link>
              </>
            )}

            <ChevronRight className="w-3 h-3 opacity-40" />
            <span className="text-[var(--color-text-main)] font-extrabold flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-full inline-block"
                style={{ backgroundColor: deck.color || "var(--color-accent)" }}
              />
              <span>{deck.name}</span>
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="default"
              onClick={handleExportTxt}
              title="Ekspor ke TXT (kanji;kana;arti)"
              className="text-[11px] h-7 px-2 flex items-center gap-1 font-semibold"
            >
              <FileText className="w-3 h-3" />
              <span className="hidden sm:inline">Ekspor TXT</span>
            </Button>
            <Button
              variant="default"
              onClick={handleExportJson}
              title="Ekspor ke JSON"
              className="text-[11px] h-7 px-2 flex items-center gap-1 font-semibold"
            >
              <Download className="w-3 h-3" />
              <span className="hidden sm:inline">Ekspor JSON</span>
            </Button>
          </div>
        </div>

        {/* Deck Title & Action Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">{deck.name}</h1>
              {subdecks.length > 0 && (
                <span className="text-[11px] font-black px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-sm">
                  {subdecks.length} Subdeck
                </span>
              )}
            </div>

            {deck.description && (
              <p className="text-xs text-[var(--color-text-muted)] mt-1 max-w-2xl line-clamp-1">
                {deck.description}
              </p>
            )}

            {/* Stats row */}
            <div className="flex items-center gap-1.5 mt-2 text-xs flex-wrap font-semibold">
              <span className="px-2 py-0.5 rounded bg-blue-500/10 text-blue-500 border border-blue-500/20 text-[11px] font-bold">
                Baru: {stats.newCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/20 text-[11px] font-bold">
                Belajar: {stats.learningCount}
              </span>
              <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 text-[11px] font-bold">
                Review: {stats.reviewCount}
              </span>
              <span className="text-[var(--color-text-muted)] text-[11px] ml-1">
                Total: <strong className="text-[var(--color-text-main)]">{stats.total}</strong> kotoba
              </span>
            </div>
          </div>

          {/* Action buttons (Tidy, compact) */}
          <div className="flex items-center gap-2 flex-wrap">
            <Button
              onClick={() => {
                setAddCardTargetDeckId(subdeckFilter !== "all" ? subdeckFilter : deck.id);
                setIsAddModalOpen(true);
              }}
              variant="default"
              className="text-xs h-9 px-3 flex items-center gap-1.5 shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Kotoba</span>
            </Button>

            <Button
              onClick={() => {
                setImportTargetDeckId(subdeckFilter !== "all" ? subdeckFilter : deck.id);
                setImportContent("");
                setImportError(null);
                setIsImportModalOpen(true);
              }}
              variant="default"
              className="text-xs h-9 px-3 flex items-center gap-1.5 shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Data</span>
            </Button>

            <Button
              onClick={() => {
                setNewSubdeckName("");
                setNewSubdeckDesc("");
                setNewSubdeckColor(DECK_COLORS[1]);
                setIsCreateSubdeckModalOpen(true);
              }}
              variant="default"
              className="text-xs h-9 px-3 flex items-center gap-1.5 bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
              title="Buat Subdeck Baru di dalam deck ini"
            >
              <FolderPlus className="w-3.5 h-3.5" />
              <span>+ Subdeck</span>
            </Button>

            {stats.dueCount > 0 ? (
              <Button
                onClick={() => navigate(`/anki/${activeStudyDeckId}/study?scope=due`)}
                disabled={cardsInSelectedSubdeck.length === 0}
                className="text-xs h-9 flex items-center gap-1.5 bg-[var(--color-text-main)] text-[var(--color-bg-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] font-black px-4 hover:opacity-90"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Mulai Belajar ({stats.dueCount})</span>
              </Button>
            ) : (
              <Button
                onClick={() => navigate(`/anki/${activeStudyDeckId}/study?scope=all`)}
                disabled={cardsInSelectedSubdeck.length === 0}
                className="text-xs h-9 flex items-center gap-1.5 bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[3px_3px_0px_var(--color-shadow-main)] font-black px-4 hover:opacity-90"
                title="Semua kartu jatuh tempo hari ini sudah selesai. Klik untuk latihan bebas (Cram)."
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Latihan Bebas ({stats.total})</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      {/* Subdeck Navigation: Dropdown + Compact Fast Chips */}
      {subdecks.length > 0 && (
        <div className="mb-3.5 p-2 rounded-xl bg-[var(--color-bg-card)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]">
          <div className="flex items-center gap-2">
            {/* Quick dropdown with full names */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Layers className="w-3.5 h-3.5 text-[var(--color-accent)] shrink-0" />
              <select
                value={subdeckFilter}
                onChange={(e) => setSubdeckFilter(e.target.value)}
                className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-nav)] text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] max-w-[170px] sm:max-w-[260px] truncate"
              >
                <option value="all">📂 Semua Subdeck ({cards.length})</option>
                <option value="direct">📁 Deck Utama ({cards.filter((c) => c.deck_id === deck.id).length})</option>
                {subdecks.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    ↳ {sub.name} ({cards.filter((c) => c.deck_id === sub.id).length})
                  </option>
                ))}
              </select>
            </div>

            <div className="h-5 w-px bg-[var(--color-border-main)]/30 shrink-0" />

            {/* Horizontal Compact Fast-Pills */}
            <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar text-xs flex-1 py-0.5">
              <button
                onClick={() => setSubdeckFilter("all")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all whitespace-nowrap shrink-0 ${
                  subdeckFilter === "all"
                    ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] shadow-sm"
                    : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
                }`}
              >
                Semua ({cards.length})
              </button>

              {subdecks.map((sub) => {
                const subCount = cards.filter((c) => c.deck_id === sub.id).length;
                const isActive = subdeckFilter === sub.id;
                const shortLabel = getShortSubdeckName(sub.name);

                return (
                  <button
                    key={sub.id}
                    onClick={() => setSubdeckFilter(sub.id)}
                    title={`${sub.name} (${subCount} kotoba)`}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-all flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      isActive
                        ? "bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-sm border border-[var(--color-border-main)]"
                        : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)]/80"
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full inline-block shrink-0"
                      style={{ backgroundColor: sub.color || "var(--color-accent)" }}
                    />
                    <span>{shortLabel}</span>
                    <span className="opacity-75 font-mono text-[10px]">({subCount})</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* If a subdeck is active, show full title indicator */}
          {subdeckFilter !== "all" && subdeckFilter !== "direct" && (
            <div className="mt-2 pt-2 border-t border-[var(--color-border-main)]/20 flex items-center justify-between text-xs px-1">
              <div className="flex items-center gap-1.5 truncate">
                <span className="text-[var(--color-text-muted)] font-medium">Subdeck aktif:</span>
                <span className="font-bold text-[var(--color-text-main)] truncate">
                  {allDecksMap.get(subdeckFilter)?.name}
                </span>
                <span className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-[var(--color-accent)]/20 text-[var(--color-text-main)] shrink-0">
                  {cardsInSelectedSubdeck.length} kartu
                </span>
              </div>
              <button
                onClick={() => setSubdeckFilter("all")}
                className="text-[11px] font-bold text-[var(--color-accent)] hover:underline shrink-0 ml-2"
              >
                Lihat Semua
              </button>
            </div>
          )}
        </div>
      )}

      {/* Search and Status Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
        {/* Search */}
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari kanji, kana, romaji, atau arti..."
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] shadow-sm"
          />
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 overflow-x-auto custom-scrollbar pb-0.5 text-xs">
          <button
            onClick={() => setFilterState("all")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
              filterState === "all"
                ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
                : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
            }`}
          >
            Semua ({stats.total})
          </button>
          <button
            onClick={() => setFilterState("due")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
              filterState === "due"
                ? "bg-rose-500 text-white"
                : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-rose-500"
            }`}
          >
            Jatuh Tempo ({stats.dueCount})
          </button>
          <button
            onClick={() => setFilterState("new")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
              filterState === "new"
                ? "bg-blue-500 text-white"
                : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-blue-500"
            }`}
          >
            Baru ({stats.newCount})
          </button>
          <button
            onClick={() => setFilterState("learning")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
              filterState === "learning"
                ? "bg-amber-500 text-white"
                : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-amber-500"
            }`}
          >
            Belajar ({stats.learningCount})
          </button>
          <button
            onClick={() => setFilterState("review")}
            className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors whitespace-nowrap ${
              filterState === "review"
                ? "bg-emerald-500 text-white"
                : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-emerald-500"
            }`}
          >
            Review ({stats.reviewCount})
          </button>
        </div>
      </div>

      {/* Cards List Table (High Density & Clean) */}
      {filteredCards.length === 0 ? (
        <Card className="p-12 text-center border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] bg-[var(--color-bg-card)] rounded-[var(--radius-md)]">
          <p className="text-sm text-[var(--color-text-muted)] font-medium">
            {cardsInSelectedSubdeck.length === 0
              ? "Deck / Subdeck ini belum memiliki kotoba. Klik '+ Kotoba' atau 'Import Data'."
              : "Tidak ada kotoba yang cocok dengan pencarian atau filter yang dipilih."}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredCards.map((card, idx) => {
            const p = progressMap.get(card.id);
            const state = p ? p.state : State.New;
            const now = new Date();
            const dueDate = p ? new Date(p.due) : now;
            const isDue = dueDate <= now;

            const cardDeck = allDecksMap.get(card.deck_id);

            return (
              <Card
                key={card.id}
                className="px-3.5 py-2.5 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:shadow-[2px_2px_0px_var(--color-shadow-main)] transition-all bg-[var(--color-bg-card)] rounded-lg group"
              >
                {/* Left: Kanji & Kana */}
                <div className="flex items-center gap-2.5 min-w-[200px] sm:max-w-[280px]">
                  <span className="text-[11px] font-mono text-[var(--color-text-muted)] w-5 text-right shrink-0">
                    {idx + 1}.
                  </span>
                  <div className="truncate">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base font-bold jp-text text-[var(--color-text-main)] truncate">
                        {card.kanji}
                      </span>
                      <button
                        onClick={() => playAudio(card.kana || card.kanji)}
                        title="Dengarkan pengucapan"
                        className="p-0.5 text-[var(--color-text-muted)] hover:text-[var(--color-accent)] transition-colors rounded shrink-0"
                      >
                        <Volume2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] text-[var(--color-text-muted)] jp-text truncate">
                      {card.kana}
                      {card.romaji && (
                        <span className="ml-1 opacity-70 font-sans text-[10px]">({card.romaji})</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Center: Meaning & Notes */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs sm:text-sm font-semibold text-[var(--color-text-main)]">
                      {card.meaning}
                    </span>
                    {/* Show subdeck badge if viewing combined cards */}
                    {subdeckFilter === "all" && subdecks.length > 0 && cardDeck && (
                      <span
                        onClick={() => setSubdeckFilter(cardDeck.id)}
                        className="cursor-pointer text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] transition-colors inline-flex items-center gap-1 border border-[var(--color-border-main)]/20"
                        title={`Filter hanya "${cardDeck.name}"`}
                      >
                        <span
                          className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                          style={{ backgroundColor: cardDeck.color || "var(--color-accent)" }}
                        />
                        <span className="truncate max-w-[120px]">{getShortSubdeckName(cardDeck.name)}</span>
                      </span>
                    )}
                  </div>
                  {card.notes && (
                    <div className="text-[11px] text-[var(--color-text-muted)] mt-0.5 line-clamp-1 italic">
                      {card.notes}
                    </div>
                  )}
                </div>

                {/* Right: Progress Status & Actions */}
                <div className="flex items-center justify-between sm:justify-end gap-2.5 shrink-0 pt-1.5 sm:pt-0 border-t sm:border-t-0 border-[var(--color-border-main)]/20">
                  {/* Status Badge */}
                  <div>
                    {state === State.New ? (
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 border border-blue-500/30">
                        Baru
                      </span>
                    ) : state === State.Learning || state === State.Relearning ? (
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/30">
                        Belajar {isDue ? "(Due)" : `(${formatInterval(dueDate, now)})`}
                      </span>
                    ) : (
                      <span className="inline-block text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-500 border border-emerald-500/30">
                        Review {isDue ? "(Due)" : `(${formatInterval(dueDate, now)})`}
                      </span>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-0.5">
                    {/* Move Deck Action (if subdecks or parent exists) */}
                    {(subdecks.length > 0 || parentDeck) && (
                      <button
                        onClick={() => {
                          setMovingCard(card);
                          setTargetMoveDeckId(card.deck_id);
                        }}
                        title="Pindahkan kotoba ke Subdeck lain"
                        className="p-1 rounded hover:bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-[var(--color-accent)] transition-colors"
                      >
                        <FolderInput className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setEditingCard(card);
                        setEditKanji(card.kanji);
                        setEditKana(card.kana);
                        setEditRomaji(card.romaji || "");
                        setEditMeaning(card.meaning);
                        setEditNotes(card.notes || "");
                      }}
                      title="Edit Kotoba"
                      className="p-1 rounded hover:bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {p && (
                      <button
                        onClick={() => handleResetCardProgress(card.id)}
                        title="Reset Progress Kartu Ini"
                        className="p-1 rounded hover:bg-amber-500/10 text-[var(--color-text-muted)] hover:text-amber-500 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    )}

                    <button
                      onClick={() => setDeletingCard(card)}
                      title="Hapus Kotoba"
                      className="p-1 rounded hover:bg-rose-500/10 text-[var(--color-text-muted)] hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Modal: Tambah Subdeck Baru */}
      <Modal
        isOpen={isCreateSubdeckModalOpen}
        onClose={() => setIsCreateSubdeckModalOpen(false)}
        title={`Tambah Subdeck ke "${deck.name}"`}
      >
        <form onSubmit={handleCreateSubdeck} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Nama Subdeck <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={newSubdeckName}
              onChange={(e) => setNewSubdeckName(e.target.value)}
              placeholder="Contoh: Hari 1; Hari 2; Hari 3; Hari 4"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />

            {/* Live preview if user typed multiple names separated by semicolon or comma */}
            {parsedCreateSubdeckNames.length > 1 && (
              <div className="mt-2.5 p-2.5 rounded-lg bg-[var(--color-accent)]/15 border border-[var(--color-accent)]/40 text-xs">
                <div className="font-extrabold text-[var(--color-text-main)] flex items-center gap-1.5 mb-1.5">
                  <span className="w-2 h-2 rounded-full bg-[var(--color-accent)] inline-block" />
                  <span>Akan dibuat {parsedCreateSubdeckNames.length} subdeck secara otomatis:</span>
                </div>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scrollbar">
                  {parsedCreateSubdeckNames.map((n: string, i: number) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded-md bg-[var(--color-bg-card)] border border-[var(--color-border-main)]/30 text-[11px] font-bold text-[var(--color-text-main)] shadow-sm"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </div>
            )}

            <p className="text-[11px] text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
              💡 <strong>Bisa buat banyak subdeck sekaligus!</strong> Pisahkan nama dengan titik koma (<code>;</code>) atau koma (<code>,</code>). Contoh: <span className="font-mono font-semibold">Hari 1; Hari 2; Hari 3; Hari 4</span>
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Deskripsi Subdeck (Opsional)
            </label>
            <textarea
              rows={2}
              value={newSubdeckDesc}
              onChange={(e) => setNewSubdeckDesc(e.target.value)}
              placeholder="Target materi atau catatan untuk subdeck ini..."
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-2">
              Warna Penanda
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {DECK_COLORS.map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setNewSubdeckColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    newSubdeckColor === c ? "scale-110 border-black dark:border-white ring-2 ring-offset-2 ring-black dark:ring-white" : "border-transparent opacity-80 hover:opacity-100"
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              type="button"
              variant="default"
              onClick={() => setIsCreateSubdeckModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              {parsedCreateSubdeckNames.length > 1
                ? `Simpan ${parsedCreateSubdeckNames.length} Subdeck Sekaligus`
                : "Simpan Subdeck"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Tambah Kotoba Manual */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title="Tambah Kotoba Baru"
      >
        <form onSubmit={handleAddCard} className="space-y-4">
          {/* Target Deck/Subdeck Selector */}
          {subdecks.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Target Deck / Subdeck
              </label>
              <select
                value={addCardTargetDeckId || (subdeckFilter !== "all" ? subdeckFilter : deck.id)}
                onChange={(e) => setAddCardTargetDeckId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                <option value={deck.id}>📁 {deck.name} (Deck Utama Langsung)</option>
                {subdecks.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    ↳ 📄 {sub.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Kanji / Kosakata Utama
            </label>
            <input
              type="text"
              value={newKanji}
              onChange={(e) => {
                setNewKanji(e.target.value);
                if (!newKana) setNewKana(e.target.value);
              }}
              placeholder="Contoh: 食品衛生 (boleh kosong jika hiragana saja)"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm jp-text"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Kana / Furigana
            </label>
            <input
              type="text"
              value={newKana}
              onChange={(e) => {
                const val = e.target.value;
                setNewKana(val);
                setNewRomaji(kanaToRomaji(val));
              }}
              placeholder="Contoh: しょくひんえいせい"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm jp-text"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Romaji
            </label>
            <input
              type="text"
              value={newRomaji}
              onChange={(e) => setNewRomaji(e.target.value)}
              placeholder="Contoh: shokuhin'eisei (otomatis terisi)"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Arti Bahasa Indonesia <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={newMeaning}
              onChange={(e) => setNewMeaning(e.target.value)}
              placeholder="Contoh: Kebersihan makanan"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Catatan / Contoh Kalimat (Opsional)
            </label>
            <textarea
              rows={2}
              value={newNotes}
              onChange={(e) => setNewNotes(e.target.value)}
              placeholder="Keterangan tambahan atau contoh penggunaan..."
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              type="button"
              variant="default"
              onClick={() => setIsAddModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              Simpan Kotoba
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Kotoba */}
      <Modal
        isOpen={!!editingCard}
        onClose={() => setEditingCard(null)}
        title="Edit Kotoba"
      >
        <form onSubmit={handleEditCard} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Kanji / Kosakata Utama
            </label>
            <input
              type="text"
              value={editKanji}
              onChange={(e) => setEditKanji(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm jp-text"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Kana / Furigana
            </label>
            <input
              type="text"
              value={editKana}
              onChange={(e) => {
                setEditKana(e.target.value);
                setEditRomaji(kanaToRomaji(e.target.value));
              }}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm jp-text"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Romaji
            </label>
            <input
              type="text"
              value={editRomaji}
              onChange={(e) => setEditRomaji(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Arti Bahasa Indonesia <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editMeaning}
              onChange={(e) => setEditMeaning(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Catatan / Contoh Kalimat
            </label>
            <textarea
              rows={2}
              value={editNotes}
              onChange={(e) => setEditNotes(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              type="button"
              variant="default"
              onClick={() => setEditingCard(null)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Pindahkan Kotoba ke Deck / Subdeck Lain */}
      <Modal
        isOpen={!!movingCard}
        onClose={() => setMovingCard(null)}
        title="Pindahkan Kotoba ke Deck / Subdeck Lain"
      >
        <form onSubmit={handleMoveCard} className="space-y-4">
          <p className="text-xs text-[var(--color-text-muted)]">
            Pindahkan kartu{" "}
            <strong className="text-[var(--color-text-main)]">
              &quot;{movingCard?.kanji} ({movingCard?.meaning})&quot;
            </strong>{" "}
            ke subdeck yang sesuai:
          </p>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1">
              Pilih Target Deck / Subdeck
            </label>
            <select
              value={targetMoveDeckId}
              onChange={(e) => setTargetMoveDeckId(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            >
              {parentDeck && (
                <option value={parentDeck.id}>
                  📁 {parentDeck.name} (Deck Induk)
                </option>
              )}
              <option value={deck.id}>
                📁 {deck.name} {deck.parent_id ? "(Subdeck Ini)" : "(Deck Utama)"}
              </option>
              {subdecks.map((sub) => (
                <option key={sub.id} value={sub.id}>
                  ↳ 📄 {sub.name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              type="button"
              variant="default"
              onClick={() => setMovingCard(null)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              Pindahkan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Import Data ke Deck Ini */}
      <Modal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        title={`Import Kotoba ke "${deck.name}"`}
        className="max-w-2xl"
      >
        <form onSubmit={handleImportToDeck} className="space-y-4">
          <div className="p-3 bg-[var(--color-bg-nav)] rounded-lg text-xs leading-relaxed border border-[var(--color-border-main)]">
            <strong>Format baris:</strong>
            <p className="font-mono text-emerald-600 dark:text-emerald-400 mt-1">kanji;kana;arti</p>
            <p className="text-[var(--color-text-muted)] mt-1.5 leading-relaxed">
              💡 <strong>Tips Multi-Subdeck:</strong> Anda bisa mengimpor banyak subdeck sekaligus! Gunakan header <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded"># Hari 1</code>, <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded"># Hari 2</code>, atau format baris <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded">Hari 1;kanji;kana;arti</code>. Subdeck akan otomatis dibuat jika belum ada!
            </p>
          </div>

          {/* Target Deck/Subdeck Selector */}
          {subdecks.length > 0 && (
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1">
                Target Default Kotoba
              </label>
              <select
                value={importTargetDeckId || (subdeckFilter !== "all" ? subdeckFilter : deck.id)}
                onChange={(e) => setImportTargetDeckId(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                <option value={deck.id}>📁 {deck.name} (Deck Utama Langsung)</option>
                {subdecks.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    ↳ 📄 {sub.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-[var(--color-text-muted)] mt-1">
                (Kotoba tanpa penanda subdeck akan masuk ke target ini)
              </p>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider">
                Isi Data Kotoba
              </label>
              <label className="cursor-pointer text-xs font-bold text-[var(--color-accent)] hover:underline flex items-center gap-1">
                <Upload className="w-3.5 h-3.5" />
                Unggah File TXT / JSON
                <input
                  type="file"
                  accept=".txt,.json"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <textarea
              rows={8}
              value={importContent}
              onChange={(e) => setImportContent(e.target.value)}
              placeholder={`Contoh TXT Biasa:
食品衛生;しょくひんえいせい;Kebersihan makanan
手洗い;てあらい;Cuci tangan

Atau Contoh Multi-Subdeck Otomatis:
# Hari 1: Kebersihan
食品衛生;しょくひんえいせい;Kebersihan makanan
手洗い;てあらい;Cuci tangan

# Hari 2: Keselamatan
安全第一;あんぜんだいいち;Utamakan keselamatan`}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
          </div>

          {importError && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{importError}</span>
            </div>
          )}

          {importSuccess && (
            <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
              {importSuccess}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              type="button"
              variant="default"
              onClick={() => setIsImportModalOpen(false)}
            >
              Batal
            </Button>
            <Button
              type="submit"
              className="bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              Tambahkan ke Deck
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Konfirmasi Hapus Kotoba */}
      <Modal
        isOpen={!!deletingCard}
        onClose={() => setDeletingCard(null)}
        title="Hapus Kotoba"
      >
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-text-muted)]">
            Apakah Anda yakin ingin menghapus kartu{" "}
            <strong className="text-[var(--color-text-main)]">
              &quot;{deletingCard?.kanji} ({deletingCard?.meaning})&quot;
            </strong>
            ?
          </p>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button
              variant="default"
              onClick={() => setDeletingCard(null)}
            >
              Batal
            </Button>
            <Button
              onClick={handleDeleteCard}
              className="bg-rose-500 hover:bg-rose-600 text-white shadow-[2px_2px_0px_var(--color-shadow-main)] font-bold"
            >
              Hapus
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
