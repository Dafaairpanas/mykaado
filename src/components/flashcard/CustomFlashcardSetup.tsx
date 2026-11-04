import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import { Modal } from "@/components/ui/modal";
import { db } from "@/lib/db";
import { AnkiEngine, type DeckTreeNode } from "@/lib/anki-engine";
import { parseImportText, parseImportJson } from "@/lib/anki-import";
import { kanaToRomaji } from "@/lib/romaji";
import type { CustomDeck, CustomCard } from "@/types";
import {
  Play,
  Plus,
  Upload,
  Settings,
  Trash2,
  Edit2,
  BookOpen,
  Search,
  SlidersHorizontal,
  ChevronDown,
  Layers,
  FolderPlus,
  AlertCircle,
  Shuffle,
} from "lucide-react";
import { cn, hasKanji } from "@/lib/utils";

const DECK_COLORS = [
  "#10b981", "#3b82f6", "#8b5cf6", "#ec4899",
  "#f59e0b", "#ef4444", "#06b6d4", "#64748b",
];

interface CustomFlashcardSetupProps {
  studyMode: string;
  setStudyMode: (m: string) => void;
  hideLabel: boolean;
  setHideLabel: (h: boolean) => void;
  isBatchEnabled: boolean;
  setIsBatchEnabled: (b: boolean) => void;
  batchSize: number;
  setBatchSize: (s: number) => void;
  isHiddenMenuOpen: boolean;
  setIsHiddenMenuOpen: (o: boolean) => void;
}

export function CustomFlashcardSetup({
  studyMode,
  setStudyMode,
  hideLabel,
  setHideLabel,
  isBatchEnabled,
  setIsBatchEnabled,
  batchSize,
  setBatchSize,
  isHiddenMenuOpen,
  setIsHiddenMenuOpen,
}: CustomFlashcardSetupProps) {
  const navigate = useNavigate();

  // Decks & Cards Data
  const [deckTree, setDeckTree] = useState<DeckTreeNode[]>([]);
  const [allDecks, setAllDecks] = useState<CustomDeck[]>([]);
  const [allCards, setAllCards] = useState<CustomCard[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Active Parent Deck Tab
  const [activeDeckId, setActiveDeckId] = useState<string>("");

  // Subdecks Selection inside active parent deck
  const [selectedSubdeckIds, setSelectedSubdeckIds] = useState<Set<string>>(new Set());

  // Ref flag agar hanya restore sekali saat mount dan tidak ditimpa effect
  const isLoadedRef = useRef(false);

  // Mobile Settings Modal
  const [isMobileSettingsOpen, setIsMobileSettingsOpen] = useState(false);

  // History count from db.history
  const [historyCount, setHistoryCount] = useState<number>(0);

  // Drag to select state
  const [isDragging, setIsDragging] = useState(false);
  const [dragAction, setDragAction] = useState<"select" | "deselect">("select");
  const [draggedSet, setDraggedSet] = useState<Set<string>>(new Set());

  // --- Admin Panel Modal State ---
  const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
  const [adminTab, setAdminTab] = useState<"decks" | "kotoba" | "import">("decks");

  // Admin: Selected Deck / Subdeck filter for kotoba management
  const [adminDeckFilter, setAdminDeckFilter] = useState<string>("all");
  const [adminKotobaSearch, setAdminKotobaSearch] = useState<string>("");

  // Admin: Create Deck / Subdeck
  const [isCreateDeckModalOpen, setIsCreateDeckModalOpen] = useState(false);
  const [newDeckParentId, setNewDeckParentId] = useState<string>("none");
  const [newDeckName, setNewDeckName] = useState("");
  const [newDeckDesc, setNewDeckDesc] = useState("");
  const [newDeckColor, setNewDeckColor] = useState(DECK_COLORS[0]);

  // Admin: Edit Deck / Subdeck
  const [editingDeck, setEditingDeck] = useState<CustomDeck | null>(null);
  const [editDeckName, setEditDeckName] = useState("");
  const [editDeckDesc, setEditDeckDesc] = useState("");
  const [editDeckColor, setEditDeckColor] = useState(DECK_COLORS[0]);

  // Admin: Delete confirmation
  const [deletingDeck, setDeletingDeck] = useState<CustomDeck | null>(null);

  // Admin: Kotoba Form (Add / Edit)
  const [isKotobaModalOpen, setIsKotobaModalOpen] = useState(false);
  const [editingCard, setEditingCard] = useState<CustomCard | null>(null);
  const [kotobaTargetDeckId, setKotobaTargetDeckId] = useState<string>("");
  const [kotobaKanji, setKotobaKanji] = useState("");
  const [kotobaKana, setKotobaKana] = useState("");
  const [kotobaMeaning, setKotobaMeaning] = useState("");
  const [kotobaNotes, setKotobaNotes] = useState("");

  // Admin: Quick Import
  const [importTargetDeckId, setImportTargetDeckId] = useState<string>("");
  const [importContent, setImportContent] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [importSuccessMsg, setImportSuccessMsg] = useState<string | null>(null);

  // --- Load Data from IndexedDB ---
  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const tree = await AnkiEngine.getDeckTree();
      setDeckTree(tree);

      const flat = await AnkiEngine.getAllDecks();
      setAllDecks(flat);

      const cards = await db.custom_cards.toArray();
      setAllCards(cards);

      if (!isLoadedRef.current) {
        // --- RESTORE PREVIOUS CUSTOM SETUP (Sesuai Permintaan User) ---
        let restoredActiveDeckId: string | null = null;
        let restoredSubdecks: string[] = [];

        // 1. Baca dari saved custom setup state khusus
        const savedCustomStr = localStorage.getItem("mykaado_custom_flashcard_setup");
        if (savedCustomStr) {
          try {
            const parsed = JSON.parse(savedCustomStr);
            if (parsed.activeDeckId && tree.some((t) => t.deck.id === parsed.activeDeckId)) {
              restoredActiveDeckId = parsed.activeDeckId;
            }
            if (Array.isArray(parsed.selectedSubdeckIds) && parsed.selectedSubdeckIds.length > 0) {
              const validIds = parsed.selectedSubdeckIds.filter((id: string) => flat.some((d) => d.id === id));
              if (validIds.length > 0) {
                restoredSubdecks = validIds;
              }
            }
            if (parsed.studyMode) setStudyMode(parsed.studyMode);
            if (parsed.hideLabel !== undefined) setHideLabel(parsed.hideLabel);
            if (typeof parsed.isBatchEnabled === "boolean") setIsBatchEnabled(parsed.isBatchEnabled);
            if (parsed.batchSize && parsed.batchSize > 0) setBatchSize(parsed.batchSize);
          } catch (e) {
            console.error("Failed to parse custom setup state:", e);
          }
        }

        // 2. Fallback ke mykaado_flashcard_config jika belum ada custom state terpisah
        if (restoredSubdecks.length === 0) {
          const savedConfigStr = localStorage.getItem("mykaado_flashcard_config");
          if (savedConfigStr) {
            try {
              const config = JSON.parse(savedConfigStr);
              if (Array.isArray(config.selectedDecks) && config.selectedDecks.length > 0) {
                const customDecksInConfig = config.selectedDecks.filter((id: string) =>
                  flat.some((d) => d.id === id)
                );
                if (customDecksInConfig.length > 0) {
                  restoredSubdecks = customDecksInConfig;
                  if (config.studyMode) setStudyMode(config.studyMode);
                  if (config.hideLabel !== undefined) setHideLabel(config.hideLabel);
                  if (typeof config.isBatchEnabled === "boolean") setIsBatchEnabled(config.isBatchEnabled);
                  if (config.batchSize && config.batchSize > 0) setBatchSize(config.batchSize);
                }
              }
            } catch (e) {}
          }
        }

        // Jika ada subdeck yang direstore tapi belum ada active parent deck, cari parent deck-nya
        if (!restoredActiveDeckId && restoredSubdecks.length > 0) {
          const firstSubdeck = flat.find((d) => d.id === restoredSubdecks[0]);
          if (firstSubdeck) {
            const parentId = firstSubdeck.parent_id || firstSubdeck.id;
            if (tree.some((t) => t.deck.id === parentId)) {
              restoredActiveDeckId = parentId;
            }
          }
        }

        const finalActiveDeckId = restoredActiveDeckId || (tree.length > 0 ? tree[0].deck.id : "");
        setActiveDeckId(finalActiveDeckId);

        // Pasang subdecks yang sesuai untuk active deck ini
        const activeNode = tree.find((t) => t.deck.id === finalActiveDeckId);
        if (activeNode) {
          const validDeckIdsForNode = new Set<string>();
          validDeckIdsForNode.add(activeNode.deck.id);
          activeNode.subdecks.forEach((s) => validDeckIdsForNode.add(s.deck.id));

          const matchedSubdecks = restoredSubdecks.filter((id) => validDeckIdsForNode.has(id));
          if (matchedSubdecks.length > 0) {
            setSelectedSubdeckIds(new Set(matchedSubdecks));
          } else {
            // Default: pilih semua subdeck di parent deck ini
            const allIds = new Set<string>();
            const direct = cards.filter((c) => c.deck_id === activeNode.deck.id);
            if (direct.length > 0 || activeNode.subdecks.length === 0) {
              allIds.add(activeNode.deck.id);
            }
            activeNode.subdecks.forEach((s) => allIds.add(s.deck.id));
            setSelectedSubdeckIds(allIds);
          }
        } else {
          setSelectedSubdeckIds(new Set());
        }

        isLoadedRef.current = true;
      } else {
        // Reload berikutnya (misal setelah aksi di modal admin)
        setActiveDeckId((prev) => {
          if (prev && tree.some((t) => t.deck.id === prev)) return prev;
          return tree.length > 0 ? tree[0].deck.id : "";
        });
        setSelectedSubdeckIds((prev) => {
          const valid = new Set<string>();
          prev.forEach((id) => {
            if (flat.some((d) => d.id === id)) valid.add(id);
          });
          return valid;
        });
      }

      try {
        const histories = await db.history.toArray();
        const uniqueHistoryCards = new Set(
          histories
            .filter((h) => {
              const r = Number(h.rating);
              return r === 1 || r === 2 || r === 3;
            })
            .map((h) => h.card_id)
        );
        setHistoryCount(uniqueHistoryCards.size);
      } catch (e) {
        console.error("Failed to load history count:", e);
      }
    } catch (e) {
      console.error("Failed to load custom flashcards data:", e);
    } finally {
      setIsLoading(false);
    }
  }, [setStudyMode, setHideLabel, setIsBatchEnabled, setBatchSize]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Current active parent deck node
  const activeDeckNode = useMemo(() => {
    return deckTree.find((t) => t.deck.id === activeDeckId) || null;
  }, [deckTree, activeDeckId]);

  // Subdecks of active parent deck
  const activeSubdecks = useMemo(() => {
    if (!activeDeckNode) return [];
    return activeDeckNode.subdecks;
  }, [activeDeckNode]);

  // Cards belonging to the active deck directly (without subdeck)
  const directCards = useMemo(() => {
    if (!activeDeckNode) return [];
    return allCards.filter((c) => c.deck_id === activeDeckNode.deck.id);
  }, [allCards, activeDeckNode]);

  // Handler saat user memilih tab deck induk secara manual
  const handleSwitchParentDeck = (newParentDeckId: string) => {
    if (newParentDeckId === activeDeckId) return;
    setActiveDeckId(newParentDeckId);

    const node = deckTree.find((t) => t.deck.id === newParentDeckId);
    if (!node) {
      setSelectedSubdeckIds(new Set());
      return;
    }
    const allIds = new Set<string>();
    const nodeDirectCards = allCards.filter((c) => c.deck_id === node.deck.id);
    if (nodeDirectCards.length > 0 || node.subdecks.length === 0) {
      allIds.add(node.deck.id);
    }
    node.subdecks.forEach((s) => allIds.add(s.deck.id));
    setSelectedSubdeckIds(allIds);
  };

  // Auto-save setup custom saat user memilih/mengubah subdeck atau pengaturan
  useEffect(() => {
    if (isLoading || !isLoadedRef.current || !activeDeckId || selectedSubdeckIds.size === 0) return;
    try {
      const customSetupState = {
        activeDeckId,
        selectedSubdeckIds: Array.from(selectedSubdeckIds),
        studyMode,
        hideLabel,
        isBatchEnabled,
        batchSize,
      };
      localStorage.setItem("mykaado_custom_flashcard_setup", JSON.stringify(customSetupState));
    } catch (e) {
      console.error("Failed to auto-save custom setup state:", e);
    }
  }, [activeDeckId, selectedSubdeckIds, studyMode, hideLabel, isBatchEnabled, batchSize, isLoading]);

  // Calculate selected cards count (memfilter kartu berkanji jika mode Kanji dipilih)
  const relevantSelectedCards = useMemo(() => {
    if (selectedSubdeckIds.size === 0) return [];
    return allCards.filter((c) => {
      if (!selectedSubdeckIds.has(c.deck_id)) return false;
      if (studyMode === "Kanji" && !hasKanji(c.kanji)) return false;
      return true;
    });
  }, [allCards, selectedSubdeckIds, studyMode]);

  const selectedCardsCount = relevantSelectedCards.length;

  // Calculate due/new cards count in selected subdecks (Kartu yang siap/perlu dipelajari hari ini)
  const [learnedCount, setLearnedCount] = useState<number>(0);
  useEffect(() => {
    async function calcLearned() {
      if (relevantSelectedCards.length === 0) {
        setLearnedCount(0);
        return;
      }
      try {
        const targetCardIds = relevantSelectedCards.map((c) => c.id);
        const chunkSize = 300;
        let progressList: any[] = [];
        for (let i = 0; i < targetCardIds.length; i += chunkSize) {
          const chunk = targetCardIds.slice(i, i + chunkSize);
          const sub = await db.progress.where("card_id").anyOf(chunk).toArray();
          progressList.push(...sub);
        }
        const progressMap = new Map(progressList.map((p) => [p.card_id, p]));

        const now = new Date();
        let dueCount = 0;
        for (const card of relevantSelectedCards) {
          const p = progressMap.get(card.id);
          // Kartu yang harus dipelajari: belum pernah direview (!p) ATAU sudah jatuh tempo (due <= now)
          if (!p || new Date(p.due) <= now) {
            dueCount++;
          }
        }
        setLearnedCount(dueCount);
      } catch (e) {
        setLearnedCount(relevantSelectedCards.length);
      }
    }
    calcLearned();
  }, [relevantSelectedCards]);
  
  // --- Selection Helpers ---
  const toggleSubdeck = (id: string) => {
    setSelectedSubdeckIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAllSubdecks = () => {
    if (!activeDeckNode) return;
    const allIds = new Set<string>();
    if (directCards.length > 0 || activeSubdecks.length === 0) {
      allIds.add(activeDeckNode.deck.id);
    }
    activeSubdecks.forEach((s) => allIds.add(s.deck.id));
    setSelectedSubdeckIds(allIds);
  };

  const clearSelection = () => {
    setSelectedSubdeckIds(new Set());
  };

  // --- Drag to Select Handlers ---
  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    const btn = target.closest("[data-subdeck-id]") as HTMLElement;
    if (btn) {
      const id = btn.getAttribute("data-subdeck-id")!;
      const isCurrentlySelected = selectedSubdeckIds.has(id);
      setIsDragging(true);
      setDragAction(isCurrentlySelected ? "deselect" : "select");
      toggleSubdeck(id);
      setDraggedSet(new Set([id]));
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging) return;
    const element = document.elementFromPoint(e.clientX, e.clientY);
    if (!element) return;
    const btn = element.closest("[data-subdeck-id]") as HTMLElement;
    if (btn) {
      const id = btn.getAttribute("data-subdeck-id")!;
      if (!draggedSet.has(id)) {
        setDraggedSet((prev) => new Set(prev).add(id));
        setSelectedSubdeckIds((prev) => {
          const next = new Set(prev);
          if (dragAction === "select") next.add(id);
          else next.delete(id);
          return next;
        });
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

  // --- Start Flashcard Session ---
  const handleStartSession = () => {
    if (selectedSubdeckIds.size === 0) return;

    // Bersihkan custom cards lama agar tidak menimpa sesi
    localStorage.removeItem("mykaado_custom_cards");

    const config = {
      selectedDecks: Array.from(selectedSubdeckIds),
      grades: [1, 2, 3],
      levels: ["ALL"],
      studyMode,
      hideLabel,
      isBatchEnabled,
      batchSize: isBatchEnabled ? batchSize : 0,
    };

    localStorage.setItem("mykaado_flashcard_config", JSON.stringify(config));

    // Simpan setup custom spesifik agar saat selesai bermain dan kembali, setup tetap sama
    const customSetupState = {
      activeDeckId,
      selectedSubdeckIds: Array.from(selectedSubdeckIds),
      studyMode,
      hideLabel,
      isBatchEnabled,
      batchSize,
    };
    localStorage.setItem("mykaado_custom_flashcard_setup", JSON.stringify(customSetupState));

    navigate("/flashcard");
  };

  // --- CRUD Functions for Admin Panel ---
  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    const names = newDeckName
      .split(/[;\n,]/)
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
    if (names.length === 0) return;

    const now = new Date();
    const startColorIdx = DECK_COLORS.indexOf(newDeckColor) >= 0 ? DECK_COLORS.indexOf(newDeckColor) : 0;

    const newDecks: CustomDeck[] = names.map((name, idx) => ({
      id: `deck-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
      name,
      description: names.length === 1 ? newDeckDesc.trim() || undefined : undefined,
      color: DECK_COLORS[(startColorIdx + idx) % DECK_COLORS.length],
      parent_id: newDeckParentId === "none" ? null : newDeckParentId,
      created_at: new Date(now.getTime() + idx * 15),
      updated_at: new Date(now.getTime() + idx * 15),
    }));

    await db.custom_decks.bulkAdd(newDecks);
    setIsCreateDeckModalOpen(false);
    setNewDeckName("");
    setNewDeckDesc("");
    await loadData();

    if (newDecks.length > 0 && newDeckParentId === "none") {
      handleSwitchParentDeck(newDecks[0].id);
    }
  };

  const handleEditDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDeck || !editDeckName.trim()) return;

    await db.custom_decks.update(editingDeck.id, {
      name: editDeckName.trim(),
      description: editDeckDesc.trim() || undefined,
      color: editDeckColor,
      updated_at: new Date(),
    });

    setEditingDeck(null);
    await loadData();
  };

  const handleDeleteDeck = async () => {
    if (!deletingDeck) return;
    await AnkiEngine.deleteDeck(deletingDeck.id);
    setDeletingDeck(null);
    await loadData();
  };

  const handleSaveKotoba = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetId = kotobaTargetDeckId || activeDeckId;
    if (!targetId || !kotobaKana.trim() || !kotobaMeaning.trim()) return;

    const now = new Date();
    const generatedRomaji = kanaToRomaji(kotobaKana.trim());

    if (editingCard) {
      await db.custom_cards.update(editingCard.id, {
        deck_id: targetId,
        kanji: kotobaKanji.trim() || kotobaKana.trim(),
        kana: kotobaKana.trim(),
        romaji: generatedRomaji,
        meaning: kotobaMeaning.trim(),
        notes: kotobaNotes.trim() || undefined,
        updated_at: now,
      });
    } else {
      const newCard: CustomCard = {
        id: `card-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        deck_id: targetId,
        kanji: kotobaKanji.trim() || kotobaKana.trim(),
        kana: kotobaKana.trim(),
        romaji: generatedRomaji,
        meaning: kotobaMeaning.trim(),
        notes: kotobaNotes.trim() || undefined,
        created_at: now,
        updated_at: now,
      };
      await db.custom_cards.add(newCard);
    }

    setIsKotobaModalOpen(false);
    setEditingCard(null);
    setKotobaKanji("");
    setKotobaKana("");
    setKotobaMeaning("");
    setKotobaNotes("");
    await loadData();
  };

  const handleDeleteKotoba = async (cardId: string) => {
    if (!window.confirm("Hapus kotoba ini?")) return;
    await db.custom_cards.delete(cardId);
    await db.progress.delete(cardId);
    await loadData();
  };

  const handleProcessImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setImportError(null);
    setImportSuccessMsg(null);

    const targetId = importTargetDeckId || activeDeckId;
    if (!targetId) {
      setImportError("Pilih deck tujuan terlebih dahulu.");
      return;
    }
    if (!importContent.trim()) {
      setImportError("Teks kotoba tidak boleh kosong.");
      return;
    }

    try {
      let parsed = parseImportText(importContent);
      if (parsed.cards.length === 0 && importContent.trim().startsWith("[")) {
        try {
          parsed = parseImportJson(importContent);
        } catch (e) {}
      }

      if (parsed.cards.length === 0) {
        setImportError("Tidak ada kartu yang valid ditemukan dari teks.");
        return;
      }

      const now = new Date();
      const subdeckNames = Array.from(
        new Set(parsed.cards.map((c) => c.subdeck).filter((s): s is string => Boolean(s)))
      );
      const subdeckMap = new Map<string, string>();

      if (subdeckNames.length > 0) {
        const existingSubs = await db.custom_decks.where("parent_id").equals(targetId).toArray();
        existingSubs.forEach((s) => subdeckMap.set(s.name.toLowerCase().trim(), s.id));

        const newSubdeckRecords: CustomDeck[] = [];
        subdeckNames.forEach((name, idx) => {
          const lower = name.toLowerCase().trim();
          if (!subdeckMap.has(lower)) {
            const newId = `deck-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`;
            subdeckMap.set(lower, newId);
            newSubdeckRecords.push({
              id: newId,
              name: name.trim(),
              color: DECK_COLORS[idx % DECK_COLORS.length],
              parent_id: targetId,
              created_at: new Date(now.getTime() + idx * 10),
              updated_at: new Date(now.getTime() + idx * 10),
            });
          }
        });

        if (newSubdeckRecords.length > 0) {
          await db.custom_decks.bulkAdd(newSubdeckRecords);
        }
      }

      const newCards: CustomCard[] = parsed.cards.map((item, idx) => {
        let destDeckId = targetId;
        if (item.subdeck) {
          const found = subdeckMap.get(item.subdeck.toLowerCase().trim());
          if (found) destDeckId = found;
        }

        return {
          id: `card-${Date.now()}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
          deck_id: destDeckId,
          kanji: item.kanji || item.kana,
          kana: item.kana,
          romaji: item.romaji || kanaToRomaji(item.kana),
          meaning: item.meaning,
          notes: item.notes,
          created_at: new Date(now.getTime() + idx * 5),
          updated_at: new Date(now.getTime() + idx * 5),
        };
      });

      await db.custom_cards.bulkAdd(newCards);

      setImportSuccessMsg(
        `Sukses mengimpor ${newCards.length} kotoba${
          subdeckNames.length > 0 ? ` ke dalam ${subdeckNames.length} subdeck` : ""
        }!`
      );
      setImportContent("");
      await loadData();
    } catch (err: any) {
      setImportError(err.message || "Gagal mengimpor file.");
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      const text = evt.target?.result as string;
      if (text) {
        setImportContent(text);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  // --- Left Settings Sidebar Content (Identical to FlashcardSetup.tsx) ---
  const settingsContent = (
    <>
      {/* Mode Belajar */}
      <div>
        <div className="text-xs font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-3">
          Mode Belajar
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Toggle
            pressed={studyMode === "Standard"}
            onPressedChange={() => setStudyMode("Standard")}
            className="py-2 h-auto flex flex-col gap-1"
            title="Jepang ke Indonesia"
          >
            <span className="text-sm font-bold">JP あ - ID</span>
            <span className="text-[10px] uppercase font-bold opacity-70">Standard</span>
          </Toggle>
          <Toggle
            pressed={studyMode === "Reverse"}
            onPressedChange={() => setStudyMode("Reverse")}
            className="py-2 h-auto flex flex-col gap-1"
            title="Indonesia ke Jepang"
          >
            <span className="text-sm font-bold">ID - JP</span>
            <span className="text-[10px] uppercase font-bold opacity-70">Reverse</span>
          </Toggle>
          <Toggle
            pressed={studyMode === "Kanji"}
            onPressedChange={() => setStudyMode("Kanji")}
            className="py-2 h-auto flex flex-col gap-1"
            title="Menebak bacaan Kanji"
          >
            <span className="text-sm font-bold">漢字 - あ</span>
            <span className="text-[10px] uppercase font-bold opacity-70">Kanji</span>
          </Toggle>
          <Toggle
            pressed={studyMode === "Mix"}
            onPressedChange={() => setStudyMode("Mix")}
            className="py-2 h-auto flex flex-col gap-1"
            title="Kombinasi campuran"
          >
            <span className="text-sm font-bold">漢字/あ - ID</span>
            <span className="text-[10px] uppercase font-bold opacity-70">Mix</span>
          </Toggle>
        </div>
      </div>

      {/* Hidden Option: Batch Sesi */}
      <div className="pt-0.5">
        <div className="flex items-center justify-between px-1">
          <button
            type="button"
            onClick={() => setIsHiddenMenuOpen(!isHiddenMenuOpen)}
            className="group inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] opacity-40 hover:opacity-100 transition-all select-none py-1"
          >
            <SlidersHorizontal className="w-3 h-3 transition-transform group-hover:scale-110" />
            <span>Opsi batch</span>
            {isBatchEnabled && (
              <span className="text-[10px] font-mono font-bold text-[var(--color-text-main)]">
                • {batchSize} krt
              </span>
            )}
            <ChevronDown
              className={cn("w-3 h-3 transition-transform duration-200", isHiddenMenuOpen && "rotate-180")}
            />
          </button>

          {isBatchEnabled && !isHiddenMenuOpen && (
            <button
              type="button"
              onClick={() => setIsBatchEnabled(false)}
              className="text-[10px] text-[var(--color-text-muted)] hover:text-red-500 opacity-40 hover:opacity-100 transition-opacity underline"
              title="Nonaktifkan mode batch"
            >
              Reset
            </button>
          )}
        </div>

        {isHiddenMenuOpen && (
          <div className="mt-2 p-3 rounded-[var(--radius-sm)] bg-[var(--color-bg-nav)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] flex flex-col gap-3 animate-in fade-in slide-in-from-top-1 duration-150">
            <div className="flex items-center justify-between pb-2 border-b border-[var(--color-border-main)]/15">
              <div className="flex flex-col">
                <span className="font-bold text-xs flex items-center gap-1.5">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--color-text-main)]" />
                  Batas Kartu per Sesi
                </span>
                <span className="text-[10px] text-[var(--color-text-muted)]">
                  {isBatchEnabled ? `Aktif (${batchSize} kartu diacak)` : "Nonaktif (review semua kartu)"}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsBatchEnabled(!isBatchEnabled)}
                className={`w-11 h-6 rounded-full p-0.5 transition-colors border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] flex items-center shrink-0 ${
                  isBatchEnabled ? "bg-[var(--color-text-main)]" : "bg-[var(--color-bg-card)]"
                }`}
              >
                <div
                  className={`w-4 h-4 rounded-full bg-[var(--color-bg-main)] transition-transform border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] ${
                    isBatchEnabled ? "translate-x-5" : ""
                  }`}
                />
              </button>
            </div>

            {isBatchEnabled && (
              <div className="flex flex-col gap-2.5 animate-in fade-in duration-150">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mb-1">
                    Preset Sesi:
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[10, 20, 30, 50].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setBatchSize(num)}
                        className={cn(
                          "py-1 text-xs font-extrabold rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid transition-all active:translate-y-[1px]",
                          batchSize === num
                            ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] border-[var(--color-border-main)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                            : "bg-[var(--color-bg-card)] text-[var(--color-text-muted)] border-[var(--color-border-main)] hover:text-[var(--color-text-main)]"
                        )}
                      >
                        {num}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setBatchSize(Math.max(10, selectedCardsCount > 0 ? selectedCardsCount : 100))}
                      className={cn(
                        "py-1 text-xs font-extrabold rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid transition-all active:translate-y-[1px]",
                        batchSize >= (selectedCardsCount > 0 ? selectedCardsCount : 100)
                          ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] border-[var(--color-border-main)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                          : "bg-[var(--color-bg-card)] text-[var(--color-text-muted)] border-[var(--color-border-main)] hover:text-[var(--color-text-main)]"
                      )}
                    >
                      Max
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-2.5 bg-[var(--color-bg-card)] p-2 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[1px_1px_0px_var(--color-shadow-main)]">
                  <input
                    type="range"
                    min={5}
                    max={Math.max(50, selectedCardsCount > 0 ? selectedCardsCount : 100)}
                    step={5}
                    value={batchSize}
                    onChange={(e) => setBatchSize(Number(e.target.value))}
                    className="flex-1 accent-[var(--color-text-main)] cursor-pointer h-2 bg-[var(--color-bg-nav)] rounded-lg"
                  />
                  <div className="flex items-center gap-1 shrink-0">
                    <input
                      type="number"
                      min={1}
                      max={selectedCardsCount > 0 ? selectedCardsCount : 999}
                      value={batchSize}
                      onChange={(e) => setBatchSize(Math.max(1, parseInt(e.target.value, 10) || 1))}
                      className="w-14 px-1 py-1 text-center font-mono font-bold text-xs bg-[var(--color-bg-nav)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] rounded shadow-[1px_1px_0px_var(--color-shadow-main)] focus:outline-none focus:ring-1 focus:ring-[var(--color-border-main)]"
                    />
                    <span className="text-[10px] font-bold text-[var(--color-text-muted)]">krt</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Button Kelola Admin */}
      <Button
        variant="default"
        onClick={() => {
          setAdminTab("decks");
          setIsAdminModalOpen(true);
        }}
        className="w-full text-xs font-bold py-2.5 flex items-center justify-center gap-2"
      >
        <Settings className="w-4 h-4" /> Kelola Deck & Kotoba (Admin)
      </Button>
    </>
  );

  return (
    <>
      <div className="flex flex-col lg:flex-row gap-6">
        {/* Left Column: Control Panel (Desktop Only) */}
        <div className="hidden lg:flex w-[340px] flex-col gap-6 shrink-0">
          <Card className="p-5 flex flex-col gap-6">
            {settingsContent}
          </Card>

          {/* Start Button */}
          <Button
            variant="primary"
            size="lg"
            className="w-full text-lg h-14 font-extrabold shadow-[2px_2px_0px_var(--color-shadow-main)]"
            disabled={selectedSubdeckIds.size === 0}
            onClick={handleStartSession}
          >
            START SESSION {isBatchEnabled && batchSize > 0 ? `(${batchSize})` : ""}{" "}
            <Play className="w-5 h-5 ml-2 fill-current" />
          </Button>
        </div>

        {/* Right Column: Stats & Library Select */}
        <div className="flex-1 flex flex-col gap-6">
          {/* Stats Row */}
          <Card className="flex flex-wrap sm:flex-nowrap items-center p-2 sm:p-4 gap-y-2 sm:gap-y-0 divide-y sm:divide-y-0 sm:divide-x divide-[var(--color-border-main)] shadow-sm">
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0">
              <div className="text-xl sm:text-2xl font-extrabold">{selectedSubdeckIds.size}</div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Decks</div>
            </div>
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0 border-t-0 sm:border-t-0">
              <div className="text-xl sm:text-2xl font-extrabold">
                {selectedCardsCount === 0 ? "--" : selectedCardsCount}
              </div>
              <div className="text-[10px] font-bold text-[var(--color-text-muted)] uppercase tracking-wider">Total</div>
            </div>
            <div className="flex-1 min-w-[50%] sm:min-w-0 flex flex-col items-center text-center py-1 sm:py-0">
              <div className="text-xl sm:text-2xl font-extrabold text-[var(--color-fsrs-again)]">
                {learnedCount}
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

          {/* Library Select Card */}
          <Card className="p-4 sm:p-5 flex-1 flex flex-col">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold">Library Select</h2>
                <div className="px-2 py-0.5 bg-[var(--color-bg-nav)] rounded-full text-[10px] font-bold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
                  {selectedSubdeckIds.size} Selected
                </div>
              </div>

              {isBatchEnabled && batchSize > 0 && (
                <button
                  type="button"
                  onClick={() => setIsMobileSettingsOpen(true)}
                  className="lg:hidden flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-extrabold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-nav)] text-[var(--color-text-main)] shadow-[1px_1px_0px_var(--color-shadow-main)] transition-colors"
                  title="Atur Batch per Sesi"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>Batch: {batchSize}</span>
                </button>
              )}
            </div>

            {/* Parent Deck Switcher Row */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3 pb-3 border-b border-[var(--color-border-main)]/20">
              <div className="flex flex-wrap items-center gap-1.5 overflow-x-auto">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)] mr-1">
                  Deck:
                </span>
                {deckTree.length === 0 ? (
                  <span className="text-xs text-[var(--color-text-muted)] italic">Belum ada deck</span>
                ) : (
                  deckTree.map((root) => {
                    const isActive = root.deck.id === activeDeckId;
                    return (
                      <Button
                        key={root.deck.id}
                        variant={isActive ? "primary" : "default"}
                        size="sm"
                        onClick={() => handleSwitchParentDeck(root.deck.id)}
                        className="text-xs font-bold flex items-center gap-1.5"
                      >
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: root.deck.color || "var(--color-accent)" }}
                        />
                        <span>{root.deck.name}</span>
                        <span className="text-[10px] opacity-75 font-mono">({root.stats.total})</span>
                      </Button>
                    );
                  })
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    setNewDeckParentId("none");
                    setNewDeckName("");
                    setIsCreateDeckModalOpen(true);
                  }}
                  className="text-xs font-bold"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" /> Deck Baru
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    setAdminTab("decks");
                    setIsAdminModalOpen(true);
                  }}
                  className="text-xs font-bold"
                >
                  <Settings className="w-3.5 h-3.5 mr-1" /> Kelola
                </Button>
              </div>
            </div>

            {/* Subdeck Quick Select Buttons */}
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div className="flex flex-wrap gap-1.5">
                <Button variant="default" size="sm" onClick={selectAllSubdecks}>
                  Semua Subdeck
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={clearSelection}
                  className="text-[var(--color-fsrs-again)] !border-[var(--color-fsrs-again)]"
                >
                  Clear
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    if (!activeDeckNode) return;
                    setNewDeckParentId(activeDeckNode.deck.id);
                    setNewDeckName("");
                    setNewDeckDesc("");
                    setIsCreateDeckModalOpen(true);
                  }}
                >
                  <FolderPlus className="w-3.5 h-3.5 mr-1" /> + Subdeck
                </Button>
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    setAdminTab("import");
                    setImportTargetDeckId(activeDeckId);
                    setIsAdminModalOpen(true);
                  }}
                >
                  <Upload className="w-3.5 h-3.5 mr-1" /> Import Data
                </Button>
              </div>

              <Button
                variant="default"
                size="sm"
                onClick={() => {
                  setAdminTab("kotoba");
                  setAdminDeckFilter(activeDeckId || "all");
                  setIsAdminModalOpen(true);
                }}
                className="text-xs font-bold"
              >
                <BookOpen className="w-3.5 h-3.5 mr-1" /> Kelola Kotoba
              </Button>
            </div>

            {/* Subdecks Grid with Drag to Select (Exact button style as FlashcardSetup.tsx) */}
            {deckTree.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-3">
                <Layers className="w-12 h-12 text-[var(--color-text-muted)] opacity-50" />
                <h3 className="font-extrabold text-base">Belum Ada Deck Custom</h3>
                <p className="text-xs text-[var(--color-text-muted)] max-w-sm">
                  Buat deck baru atau import file kotoba Anda untuk mulai belajar dengan flashcard kustom.
                </p>
                <div className="flex gap-2 mt-2">
                  <Button
                    variant="primary"
                    onClick={() => {
                      setNewDeckParentId("none");
                      setIsCreateDeckModalOpen(true);
                    }}
                    className="font-bold text-xs"
                  >
                    <Plus className="w-3.5 h-3.5 mr-1" /> Buat Deck Baru
                  </Button>
                  <Button
                    variant="default"
                    onClick={() => {
                      setAdminTab("import");
                      setIsAdminModalOpen(true);
                    }}
                    className="font-bold text-xs"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1" /> Import Data
                  </Button>
                </div>
              </div>
            ) : activeSubdecks.length === 0 && directCards.length === 0 ? (
              <div className="py-12 flex flex-col items-center justify-center text-center gap-2">
                <FolderPlus className="w-10 h-10 text-[var(--color-text-muted)] opacity-40" />
                <p className="text-sm font-bold">Deck ini masih kosong</p>
                <p className="text-xs text-[var(--color-text-muted)]">
                  Tambahkan subdeck atau import kotoba langsung ke dalam deck ini.
                </p>
                <div className="flex gap-2 mt-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      if (!activeDeckNode) return;
                      setNewDeckParentId(activeDeckNode.deck.id);
                      setIsCreateDeckModalOpen(true);
                    }}
                    className="font-bold text-xs"
                  >
                    <FolderPlus className="w-3.5 h-3.5 mr-1" /> + Subdeck Baru
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => {
                      setAdminTab("import");
                      setImportTargetDeckId(activeDeckId);
                      setIsAdminModalOpen(true);
                    }}
                    className="font-bold text-xs"
                  >
                    <Upload className="w-3.5 h-3.5 mr-1" /> Import Kotoba
                  </Button>
                </div>
              </div>
            ) : (
              <div
                className="pb-4 touch-pan-y select-none grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2"
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
              >
                {directCards.length > 0 && activeDeckNode && (
                  <button
                    data-subdeck-id={activeDeckNode.deck.id}
                    title={`Kartu Utama (${directCards.length} kotoba)`}
                    className={cn(
                      "h-9 px-2 rounded-[var(--radius-sm)] border-[1px] border-solid text-center font-bold text-xs transition-all flex items-center justify-center truncate",
                      selectedSubdeckIds.has(activeDeckNode.deck.id)
                        ? "bg-[var(--color-text-main)] border-[var(--color-border-main)] text-[var(--color-bg-main)] shadow-[1px_1px_0px_var(--color-shadow-main)] -translate-y-0.5"
                        : "bg-[var(--color-bg-card)] border-[var(--color-border-main)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                    )}
                  >
                    <span className="truncate">Kartu Utama</span>
                  </button>
                )}

                {activeSubdecks.map((sub) => {
                  const isSelected = selectedSubdeckIds.has(sub.deck.id);
                  return (
                    <button
                      key={sub.deck.id}
                      data-subdeck-id={sub.deck.id}
                      title={`${sub.deck.name} (${sub.stats.total} kotoba)`}
                      className={cn(
                        "h-9 px-2 rounded-[var(--radius-sm)] border-[1px] border-solid text-center font-bold text-xs transition-all flex items-center justify-center truncate",
                        isSelected
                          ? "bg-[var(--color-text-main)] border-[var(--color-border-main)] text-[var(--color-bg-main)] shadow-[1px_1px_0px_var(--color-shadow-main)] -translate-y-0.5"
                          : "bg-[var(--color-bg-card)] border-[var(--color-border-main)] text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] shadow-[1px_1px_0px_var(--color-shadow-main)]"
                      )}
                    >
                      <span className="truncate">{sub.deck.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>

      {/* Mobile Bottom Action Bar */}
      <div className="fixed bottom-0 left-0 right-0 p-3 bg-[var(--color-bg-main)] border-t-[length:var(--bw-md)] border-solid border-[var(--color-border-main)] flex gap-2 lg:hidden z-50 shadow-[0_-4px_12px_rgba(0,0,0,0.06)]">
        <Button
          variant="default"
          className="flex-none px-3.5 h-14 bg-[var(--color-bg-card)] flex flex-col items-center justify-center gap-0.5 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]"
          onClick={() => setIsMobileSettingsOpen(true)}
          title="Buka Pengaturan & Batch Sesi"
        >
          <Settings className="w-5 h-5" />
          <span className="text-[10px] font-extrabold uppercase font-mono text-[var(--color-text-main)]">
            {isBatchEnabled && batchSize > 0 ? `${batchSize} krt` : "Atur"}
          </span>
        </Button>
        <Button
          variant="primary"
          className="flex-1 h-14 text-base sm:text-lg font-extrabold shadow-[2px_2px_0px_var(--color-shadow-main)]"
          disabled={selectedSubdeckIds.size === 0}
          onClick={handleStartSession}
        >
          START SESSION {isBatchEnabled && batchSize > 0 ? `(${batchSize})` : ""}{" "}
          <Play className="w-5 h-5 ml-1.5 fill-current" />
        </Button>
      </div>

      {/* Mobile Settings Modal */}
      <Modal
        isOpen={isMobileSettingsOpen}
        onClose={() => setIsMobileSettingsOpen(false)}
        title="Pengaturan Belajar"
      >
        <div className="flex flex-col gap-6 pb-4">{settingsContent}</div>
      </Modal>

      {/* Admin Panel Modal */}
      <Modal
        isOpen={isAdminModalOpen}
        onClose={() => setIsAdminModalOpen(false)}
        title="Panel Kelola Kotoba & Deck"
        className="max-w-4xl max-h-[90vh] flex flex-col"
      >
        <div className="flex border-b border-[var(--color-border-main)]/30 mb-4 pb-2 gap-2 text-xs font-bold">
          <button
            onClick={() => setAdminTab("decks")}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
              adminTab === "decks"
                ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-nav)]"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Deck & Subdeck</span>
          </button>

          <button
            onClick={() => setAdminTab("kotoba")}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
              adminTab === "kotoba"
                ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-nav)]"
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Daftar Kotoba ({allCards.length})</span>
          </button>

          <button
            onClick={() => setAdminTab("import")}
            className={`px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
              adminTab === "import"
                ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]"
                : "text-[var(--color-text-muted)] hover:bg-[var(--color-bg-nav)]"
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Data Cepat</span>
          </button>
        </div>

        {/* Tab 1: Manage Decks & Subdecks */}
        {adminTab === "decks" && (
          <div className="space-y-4 overflow-y-auto custom-scrollbar pr-1 max-h-[60vh]">
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--color-text-muted)]">
                Kelola deck utama dan subdeck harian kamu.
              </p>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setNewDeckParentId("none");
                  setNewDeckName("");
                  setNewDeckDesc("");
                  setIsCreateDeckModalOpen(true);
                }}
                className="font-bold text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> Deck Utama Baru
              </Button>
            </div>

            <div className="space-y-3">
              {deckTree.map((root) => (
                <div
                  key={root.deck.id}
                  className="p-3.5 bg-[var(--color-bg-card)] rounded-xl border border-[var(--color-border-main)] shadow-sm space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 truncate">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: root.deck.color || "var(--color-accent)" }}
                      />
                      <span className="font-extrabold text-sm">{root.deck.name}</span>
                      <span className="text-[11px] font-mono font-bold text-[var(--color-text-muted)]">
                        ({root.stats.total} kotoba)
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        variant="default"
                        size="sm"
                        onClick={() => {
                          setNewDeckParentId(root.deck.id);
                          setNewDeckName("");
                          setNewDeckDesc("");
                          setIsCreateDeckModalOpen(true);
                        }}
                        className="h-7 text-[11px] px-2 font-bold"
                        title="Tambah Subdeck ke deck ini"
                      >
                        <FolderPlus className="w-3.5 h-3.5 mr-1" /> + Subdeck
                      </Button>
                      <button
                        onClick={() => {
                          setEditingDeck(root.deck);
                          setEditDeckName(root.deck.name);
                          setEditDeckDesc(root.deck.description || "");
                          setEditDeckColor(root.deck.color || DECK_COLORS[0]);
                        }}
                        className="p-1.5 hover:bg-[var(--color-bg-nav)] rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
                        title="Edit nama/warna"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => setDeletingDeck(root.deck)}
                        className="p-1.5 hover:bg-rose-500/10 rounded text-[var(--color-text-muted)] hover:text-rose-500"
                        title="Hapus deck"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {root.subdecks.length > 0 && (
                    <div className="pl-5 space-y-1.5 border-l-2 border-dashed border-[var(--color-border-main)]/40 ml-1.5 pt-1">
                      {root.subdecks.map((sub) => (
                        <div
                          key={sub.deck.id}
                          className="flex items-center justify-between p-2 rounded-lg bg-[var(--color-bg-nav)] text-xs"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: sub.deck.color || "var(--color-accent)" }}
                            />
                            <span className="font-bold truncate">{sub.deck.name}</span>
                            <span className="text-[10px] font-mono text-[var(--color-text-muted)]">
                              ({sub.stats.total} kotoba)
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              onClick={() => {
                                setEditingDeck(sub.deck);
                                setEditDeckName(sub.deck.name);
                                setEditDeckDesc(sub.deck.description || "");
                                setEditDeckColor(sub.deck.color || DECK_COLORS[0]);
                              }}
                              className="p-1 hover:bg-[var(--color-bg-card)] rounded text-[var(--color-text-muted)]"
                              title="Edit subdeck"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              onClick={() => setDeletingDeck(sub.deck)}
                              className="p-1 hover:bg-rose-500/10 rounded text-[var(--color-text-muted)] hover:text-rose-500"
                              title="Hapus subdeck"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 2: Manage Kotoba (List & Search) */}
        {adminTab === "kotoba" && (
          <div className="space-y-3 flex-1 flex flex-col overflow-hidden max-h-[65vh]">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-1">
                <select
                  value={adminDeckFilter}
                  onChange={(e) => setAdminDeckFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-nav)] text-xs font-bold focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)] max-w-[180px] sm:max-w-[220px]"
                >
                  <option value="all">📂 Semua Deck / Subdeck</option>
                  {allDecks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.parent_id ? `  ↳ ${d.name}` : `📁 ${d.name}`}
                    </option>
                  ))}
                </select>

                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
                  <input
                    type="text"
                    value={adminKotobaSearch}
                    onChange={(e) => setAdminKotobaSearch(e.target.value)}
                    placeholder="Cari kanji, kana, atau arti..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-nav)] text-xs focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)]"
                  />
                </div>
              </div>

              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEditingCard(null);
                  setKotobaTargetDeckId(adminDeckFilter !== "all" ? adminDeckFilter : activeDeckId);
                  setKotobaKanji("");
                  setKotobaKana("");
                  setKotobaMeaning("");
                  setKotobaNotes("");
                  setIsKotobaModalOpen(true);
                }}
                className="font-bold text-xs shrink-0"
              >
                <Plus className="w-3.5 h-3.5 mr-1" /> + Tambah Kotoba
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar border border-[var(--color-border-main)]/30 rounded-xl">
              {allCards
                .filter((card) => {
                  if (adminDeckFilter !== "all" && card.deck_id !== adminDeckFilter) return false;
                  if (!adminKotobaSearch.trim()) return true;
                  const q = adminKotobaSearch.toLowerCase().trim();
                  return (
                    card.kanji.toLowerCase().includes(q) ||
                    card.kana.toLowerCase().includes(q) ||
                    card.meaning.toLowerCase().includes(q) ||
                    (card.romaji && card.romaji.toLowerCase().includes(q))
                  );
                })
                .slice(0, 150)
                .map((card, idx) => (
                  <div
                    key={card.id}
                    className="flex items-center justify-between p-2.5 border-b border-[var(--color-border-main)]/20 hover:bg-[var(--color-bg-nav)]/40 transition-colors text-xs gap-3"
                  >
                    <div className="flex items-center gap-2 min-w-[160px] sm:min-w-[200px]">
                      <span className="text-[10px] font-mono text-[var(--color-text-muted)] w-6 shrink-0">
                        {idx + 1}.
                      </span>
                      <div>
                        <div className="font-bold jp-text text-sm text-[var(--color-text-main)]">
                          {card.kanji}
                        </div>
                        <div className="text-[10px] text-[var(--color-text-muted)] font-mono">
                          {card.kana} {card.romaji ? `(${card.romaji})` : ""}
                        </div>
                      </div>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-xs text-[var(--color-text-main)] truncate">
                        {card.meaning}
                      </div>
                      {card.notes && (
                        <div className="text-[10px] text-[var(--color-text-muted)] italic truncate">
                          {card.notes}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setEditingCard(card);
                          setKotobaTargetDeckId(card.deck_id);
                          setKotobaKanji(card.kanji);
                          setKotobaKana(card.kana);
                          setKotobaMeaning(card.meaning);
                          setKotobaNotes(card.notes || "");
                          setIsKotobaModalOpen(true);
                        }}
                        className="p-1 hover:bg-[var(--color-bg-card)] rounded text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
                        title="Edit kotoba"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteKotoba(card.id)}
                        className="p-1 hover:bg-rose-500/10 rounded text-[var(--color-text-muted)] hover:text-rose-500"
                        title="Hapus kotoba"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* Tab 3: Quick Import */}
        {adminTab === "import" && (
          <form onSubmit={handleProcessImport} className="space-y-4 overflow-y-auto max-h-[65vh] pr-1">
            <div className="p-3 bg-[var(--color-bg-nav)] rounded-lg text-xs leading-relaxed border border-[var(--color-border-main)]/40">
              <strong>Format Kotoba:</strong>
              <p className="font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">kanji;kana;arti</p>
              <p className="text-[var(--color-text-muted)] mt-1">
                💡 <strong>Multi-Subdeck Otomatis:</strong> Pisahkan materi dengan header <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded"># Hari 1</code>, <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded"># Hari 2</code> atau baris <code className="font-mono bg-[var(--color-bg-main)] px-1 rounded">Hari 1;kanji;kana;arti</code>.
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                Deck Tujuan
              </label>
              <select
                value={importTargetDeckId || activeDeckId}
                onChange={(e) => setImportTargetDeckId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold"
              >
                {allDecks.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.parent_id ? `  ↳ ${d.name}` : `📁 ${d.name}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold uppercase tracking-wider">
                  Teks Kotoba
                </label>
                <label className="cursor-pointer text-xs font-bold text-[var(--color-accent)] hover:underline flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" /> Unggah File TXT / JSON
                  <input type="file" accept=".txt,.json" onChange={handleFileUpload} className="hidden" />
                </label>
              </div>
              <textarea
                rows={8}
                value={importContent}
                onChange={(e) => setImportContent(e.target.value)}
                placeholder={`Contoh TXT:
食品衛生;しょくひんえいせい;Kebersihan makanan
手洗い;てあらい;Cuci tangan

Atau multi-subdeck:
# Hari 1: Bab 1
食品衛生;しょくひんえいせい;Kebersihan makanan

# Hari 2: Bab 2
手洗い;てあらい;Cuci tangan`}
                className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
            </div>

            {importError && (
              <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{importError}</span>
              </div>
            )}

            {importSuccessMsg && (
              <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
                {importSuccessMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-border-main)]/30">
              <Button type="submit" variant="primary" className="font-bold text-xs py-2 px-4 shadow-sm">
                Simpan & Import Sekarang
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Modal: Create Deck / Subdeck */}
      <Modal
        isOpen={isCreateDeckModalOpen}
        onClose={() => setIsCreateDeckModalOpen(false)}
        title={newDeckParentId !== "none" ? "Buat Subdeck Baru" : "Buat Deck Utama Baru"}
      >
        <form onSubmit={handleCreateDeck} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Lokasi / Tipe Deck
            </label>
            <select
              value={newDeckParentId}
              onChange={(e) => setNewDeckParentId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold"
            >
              <option value="none">Deck Utama (Tanpa Parent)</option>
              {allDecks
                .filter((d) => !d.parent_id)
                .map((parent) => (
                  <option key={parent.id} value={parent.id}>
                    ↳ Subdeck di dalam: {parent.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Nama Deck / Subdeck <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={newDeckName}
              onChange={(e) => setNewDeckName(e.target.value)}
              placeholder={newDeckParentId !== "none" ? "Contoh: Hari 1; Hari 2; Hari 3" : "Contoh: SSW Pengolahan Makanan"}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
            <p className="text-[11px] text-[var(--color-text-muted)] mt-1.5">
              💡 Pisahkan dengan titik koma (<code>;</code>) untuk membuat banyak subdeck sekaligus!
            </p>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Deskripsi (Opsional)
            </label>
            <textarea
              rows={2}
              value={newDeckDesc}
              onChange={(e) => setNewDeckDesc(e.target.value)}
              placeholder="Catatan mengenai deck ini..."
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Warna Penanda
            </label>
            <div className="flex items-center gap-2 flex-wrap">
              {DECK_COLORS.map((col) => (
                <button
                  type="button"
                  key={col}
                  onClick={() => setNewDeckColor(col)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    newDeckColor === col ? "scale-110 border-black dark:border-white shadow" : "border-transparent"
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button type="button" variant="default" onClick={() => setIsCreateDeckModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" className="font-bold">
              Simpan Deck
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Edit Deck */}
      <Modal isOpen={!!editingDeck} onClose={() => setEditingDeck(null)} title="Edit Nama / Warna Deck">
        <form onSubmit={handleEditDeck} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Nama Deck <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={editDeckName}
              onChange={(e) => setEditDeckName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">Deskripsi</label>
            <textarea
              rows={2}
              value={editDeckDesc}
              onChange={(e) => setEditDeckDesc(e.target.value)}
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">Warna Penanda</label>
            <div className="flex items-center gap-2 flex-wrap">
              {DECK_COLORS.map((col) => (
                <button
                  type="button"
                  key={col}
                  onClick={() => setEditDeckColor(col)}
                  className={`w-7 h-7 rounded-full border-2 transition-transform ${
                    editDeckColor === col ? "scale-110 border-black dark:border-white shadow" : "border-transparent"
                  }`}
                  style={{ backgroundColor: col }}
                />
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button type="button" variant="default" onClick={() => setEditingDeck(null)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" className="font-bold">
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Add / Edit Single Kotoba */}
      <Modal
        isOpen={isKotobaModalOpen}
        onClose={() => setIsKotobaModalOpen(false)}
        title={editingCard ? "Edit Kotoba" : "Tambah Kotoba Baru"}
      >
        <form onSubmit={handleSaveKotoba} className="space-y-4">
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Deck / Subdeck Tujuan
            </label>
            <select
              value={kotobaTargetDeckId || activeDeckId}
              onChange={(e) => setKotobaTargetDeckId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-semibold"
            >
              {allDecks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.parent_id ? `  ↳ ${d.name}` : `📁 ${d.name}`}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                Kanji / Huruf
              </label>
              <input
                type="text"
                value={kotobaKanji}
                onChange={(e) => setKotobaKanji(e.target.value)}
                placeholder="Contoh: 食べる"
                className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm font-bold jp-text"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
                Kana / Cara Baca <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={kotobaKana}
                onChange={(e) => setKotobaKana(e.target.value)}
                placeholder="Contoh: たべる"
                className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm jp-text"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Arti Bahasa Indonesia <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              value={kotobaMeaning}
              onChange={(e) => setKotobaMeaning(e.target.value)}
              placeholder="Contoh: Makan"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider mb-1.5">
              Catatan Tambahan (Opsional)
            </label>
            <input
              type="text"
              value={kotobaNotes}
              onChange={(e) => setKotobaNotes(e.target.value)}
              placeholder="Contoh: Golongan 2 (Ichidan)"
              className="w-full px-3.5 py-2 rounded-lg border border-[var(--color-border-main)] bg-[var(--color-bg-main)] text-sm"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button type="button" variant="default" onClick={() => setIsKotobaModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="primary" className="font-bold">
              {editingCard ? "Simpan Perubahan" : "Tambah Kotoba"}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Modal: Delete Confirmation */}
      <Modal isOpen={!!deletingDeck} onClose={() => setDeletingDeck(null)} title="Hapus Deck">
        <div className="space-y-4">
          <p className="text-sm text-[var(--color-text-muted)]">
            Apakah Anda yakin ingin menghapus deck{" "}
            <strong className="text-[var(--color-text-main)]">&quot;{deletingDeck?.name}&quot;</strong>?
            Seluruh kotoba dan subdeck di dalamnya akan dihapus.
          </p>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]">
            <Button variant="default" onClick={() => setDeletingDeck(null)}>
              Batal
            </Button>
            <Button onClick={handleDeleteDeck} className="bg-rose-500 hover:bg-rose-600 text-white font-bold">
              Ya, Hapus
            </Button>
          </div>
        </div>
      </Modal>
    </>
  );
}
