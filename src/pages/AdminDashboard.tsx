import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { db } from "@/lib/db";
import { syncManager } from "@/lib/sync";
import type { KotobaItem, KanjiItem, BunpouItem } from "@/types";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Database,
  BookOpen,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";

type ActiveTab = "kotoba" | "kanji" | "bunpou";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [adminEmail, setAdminEmail] = useState<string>("");
  const [activeTab, setActiveTab] = useState<ActiveTab>("kotoba");

  // Auth & Session Check (Strict Supabase OAuth validation)
  useEffect(() => {
    async function checkAuth() {
      const allowedEmails = (import.meta.env.VITE_ADMIN_EMAILS || "")
        .split(",")
        .map((e: string) => e.trim().toLowerCase())
        .filter(Boolean);

      const { data: { session } } = await supabase.auth.getSession();
      const userEmail = session?.user?.email?.toLowerCase();

      if (!session || !userEmail) {
        localStorage.removeItem("admin_auth");
        localStorage.removeItem("admin_email");
        navigate("/adminadit/login");
        return;
      }

      if (allowedEmails.length > 0 && !allowedEmails.includes(userEmail)) {
        await supabase.auth.signOut();
        localStorage.removeItem("admin_auth");
        localStorage.removeItem("admin_email");
        navigate("/adminadit/login");
        return;
      }

      setAdminEmail(userEmail);
      localStorage.setItem("admin_auth", "true");
      localStorage.setItem("admin_email", userEmail);
    }
    checkAuth();
  }, [navigate]);

  const handleLogout = async () => {
    localStorage.removeItem("admin_auth");
    localStorage.removeItem("admin_email");
    try {
      await supabase.auth.signOut();
    } catch (e) {}
    navigate("/adminadit/login");
  };

  // Toast State
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Bump Data Version Helper (Sync to Supabase & IndexedDB)
  const bumpDataVersion = async (tableName: string) => {
    try {
      const { data } = await supabase
        .from("data_version")
        .select("version")
        .eq("table_name", tableName)
        .maybeSingle();

      const nextVersion = (data?.version || 1) + 1;
      await supabase
        .from("data_version")
        .upsert({ table_name: tableName, version: nextVersion, updated_at: new Date().toISOString() });

      await db.sync_meta.put({
        key: tableName,
        version: nextVersion,
        updated_at: Date.now(),
      });
      console.log(`[Admin] Version bumped for ${tableName} to v${nextVersion}`);
    } catch (err) {
      console.warn("[Admin] Gagal bump data_version:", err);
    }
  };

  // ==========================================
  // TAB 1: KOTOBA STATE & CRUD
  // ==========================================
  const [kotobaList, setKotobaList] = useState<KotobaItem[]>([]);
  const [kotobaSearch, setKotobaSearch] = useState("");
  const [kotobaSourceFilter, setKotobaSourceFilter] = useState("all");
  const [kotobaChapterFilter, setKotobaChapterFilter] = useState("all");
  const [kotobaLevelFilter, setKotobaLevelFilter] = useState("all");
  const [kotobaPage, setKotobaPage] = useState(1);
  const itemsPerPage = 30;

  // Modal State Kotoba
  const [isKotobaModalOpen, setIsKotobaModalOpen] = useState(false);
  const [editingKotoba, setEditingKotoba] = useState<KotobaItem | null>(null);
  const [kotobaForm, setKotobaForm] = useState<Partial<KotobaItem>>({
    kanji: "",
    kana: "",
    romaji: "",
    meaning: "",
    level: "N5",
    priority: 1,
    source: "minna",
    chapter: "Bab 01",
  });

  // ==========================================
  // TAB 2: KANJI STATE & CRUD
  // ==========================================
  const [kanjiList, setKanjiList] = useState<KanjiItem[]>([]);
  const [kanjiSearch, setKanjiSearch] = useState("");
  const [kanjiLevelFilter, setKanjiLevelFilter] = useState("all");
  const [kanjiPage, setKanjiPage] = useState(1);

  // Modal State Kanji
  const [isKanjiModalOpen, setIsKanjiModalOpen] = useState(false);
  const [editingKanji, setEditingKanji] = useState<KanjiItem | null>(null);
  const [kanjiForm, setKanjiForm] = useState<Partial<KanjiItem>>({
    kanji: "",
    onyomi: "",
    kunyomi: "",
    meaning: "",
    level: "N5",
  });

  // ==========================================
  // TAB 3: BUNPOU STATE & CRUD
  // ==========================================
  const [bunpouList, setBunpouList] = useState<BunpouItem[]>([]);
  const [bunpouSearch, setBunpouSearch] = useState("");
  const [bunpouSourceFilter, setBunpouSourceFilter] = useState("all");
  const [bunpouChapterFilter, setBunpouChapterFilter] = useState("all");
  const [bunpouPage, setBunpouPage] = useState(1);

  // Modal State Bunpou
  const [isBunpouModalOpen, setIsBunpouModalOpen] = useState(false);
  const [editingBunpou, setEditingBunpou] = useState<BunpouItem | null>(null);
  const [bunpouForm, setBunpouForm] = useState<Partial<BunpouItem>>({
    title: "",
    meaning: "",
    formula: "",
    explanation: "",
    source: "minna",
    chapter: "Bab 01",
    level: "N5",
    tags: [],
    examples: [{ jp: "", id: "" }],
  });

  // Delete Confirmation Modal
  const [deleteConfirm, setDeleteConfirm] = useState<{
    isOpen: boolean;
    type: ActiveTab;
    id: string;
    title: string;
  }>({ isOpen: false, type: "kotoba", id: "", title: "" });

  // Initial Load from Dexie IndexedDB
  const loadAllData = async () => {
    try {
      const [kData, kjData, bpData] = await Promise.all([
        db.kotoba.toArray(),
        db.kanji.toArray(),
        db.bunpou.toArray(),
      ]);
      setKotobaList(kData);
      setKanjiList(kjData);
      setBunpouList(bpData);
    } catch (err) {
      console.error("Gagal membaca data dari IndexedDB:", err);
    }
  };

  useEffect(() => {
    loadAllData();
  }, []);

  // ==========================================
  // FILTERED DATA
  // ==========================================
  const filteredKotoba = useMemo(() => {
    return kotobaList.filter((item) => {
      if (kotobaSourceFilter !== "all" && item.source !== kotobaSourceFilter) return false;
      if (kotobaChapterFilter !== "all" && item.chapter !== kotobaChapterFilter) return false;
      if (kotobaLevelFilter !== "all" && item.level !== kotobaLevelFilter) return false;
      if (!kotobaSearch.trim()) return true;

      const q = kotobaSearch.toLowerCase();
      return (
        item.kanji.toLowerCase().includes(q) ||
        item.kana.toLowerCase().includes(q) ||
        item.romaji.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q)
      );
    });
  }, [kotobaList, kotobaSearch, kotobaSourceFilter, kotobaChapterFilter, kotobaLevelFilter]);

  const filteredKanji = useMemo(() => {
    return kanjiList.filter((item) => {
      if (kanjiLevelFilter !== "all" && item.level !== kanjiLevelFilter) return false;
      if (!kanjiSearch.trim()) return true;

      const q = kanjiSearch.toLowerCase();
      return (
        item.kanji.toLowerCase().includes(q) ||
        item.onyomi.toLowerCase().includes(q) ||
        item.kunyomi.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q)
      );
    });
  }, [kanjiList, kanjiSearch, kanjiLevelFilter]);

  const filteredBunpou = useMemo(() => {
    return bunpouList.filter((item) => {
      if (bunpouSourceFilter !== "all" && item.source !== bunpouSourceFilter) return false;
      if (bunpouChapterFilter !== "all" && item.chapter !== bunpouChapterFilter) return false;
      if (!bunpouSearch.trim()) return true;

      const q = bunpouSearch.toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.formula && item.formula.toLowerCase().includes(q)) ||
        (item.explanation && item.explanation.toLowerCase().includes(q))
      );
    });
  }, [bunpouList, bunpouSearch, bunpouSourceFilter, bunpouChapterFilter]);

  // Unique chapters for dropdowns
  const kotobaChapters = useMemo(() => {
    const set = new Set(kotobaList.map((k) => k.chapter).filter(Boolean));
    return Array.from(set).sort();
  }, [kotobaList]);

  const bunpouChapters = useMemo(() => {
    const set = new Set(bunpouList.map((b) => b.chapter).filter(Boolean));
    return Array.from(set).sort();
  }, [bunpouList]);

  // Paginated Slices
  const paginatedKotoba = useMemo(() => {
    const start = (kotobaPage - 1) * itemsPerPage;
    return filteredKotoba.slice(start, start + itemsPerPage);
  }, [filteredKotoba, kotobaPage]);

  const paginatedKanji = useMemo(() => {
    const start = (kanjiPage - 1) * itemsPerPage;
    return filteredKanji.slice(start, start + itemsPerPage);
  }, [filteredKanji, kanjiPage]);

  const paginatedBunpou = useMemo(() => {
    const start = (bunpouPage - 1) * itemsPerPage;
    return filteredBunpou.slice(start, start + itemsPerPage);
  }, [filteredBunpou, bunpouPage]);

  // ==========================================
  // HANDLERS: SAVE & DELETE KOTOBA
  // ==========================================
  const handleOpenKotobaModal = (item?: KotobaItem) => {
    if (item) {
      setEditingKotoba(item);
      setKotobaForm({ ...item });
    } else {
      setEditingKotoba(null);
      setKotobaForm({
        kanji: "",
        kana: "",
        romaji: "",
        meaning: "",
        level: "N5",
        priority: 1,
        source: "minna",
        chapter: "Bab 01",
      });
    }
    setIsKotobaModalOpen(true);
  };

  const handleSaveKotoba = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kotobaForm.kanji && !kotobaForm.kana) {
      alert("Mohon masukkan kata Jepang (Kanji atau Kana)!");
      return;
    }
    if (!kotobaForm.meaning) {
      alert("Mohon masukkan arti bahasa Indonesia!");
      return;
    }

    const id = editingKotoba
      ? editingKotoba.id
      : `kb_${kotobaForm.source}_${Date.now()}`;

    const payload: KotobaItem = {
      id,
      kanji: (kotobaForm.kanji || kotobaForm.kana || "").trim(),
      kana: (kotobaForm.kana || kotobaForm.kanji || "").trim(),
      romaji: (kotobaForm.romaji || "").trim(),
      meaning: (kotobaForm.meaning || "").trim(),
      level: kotobaForm.level || "-",
      priority: Number(kotobaForm.priority) || 1,
      source: kotobaForm.source || "minna",
      chapter: kotobaForm.chapter || "Bab 01",
    };

    try {
      // 1. Simpan ke Supabase
      const { error } = await supabase.from("kotoba").upsert(payload);
      if (error) throw error;

      // 2. Simpan ke IndexedDB lokal
      await db.kotoba.put(payload);

      // 3. Bump version agar user lain ikut sinkron
      await bumpDataVersion("kotoba");
      syncManager.notifyLocalMutation(["kotoba"]);

      // Update state lokal
      setKotobaList((prev) => {
        const idx = prev.findIndex((k) => k.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = payload;
          return updated;
        }
        return [payload, ...prev];
      });

      setIsKotobaModalOpen(false);
      showToast(editingKotoba ? "✅ Kotoba berhasil diperbarui!" : "✅ Kotoba baru berhasil ditambahkan!");
    } catch (err: any) {
      alert("Gagal menyimpan ke Supabase: " + err.message);
    }
  };

  // ==========================================
  // HANDLERS: SAVE & DELETE KANJI
  // ==========================================
  const handleOpenKanjiModal = (item?: KanjiItem) => {
    if (item) {
      setEditingKanji(item);
      setKanjiForm({ ...item });
    } else {
      setEditingKanji(null);
      setKanjiForm({
        kanji: "",
        onyomi: "",
        kunyomi: "",
        meaning: "",
        level: "N5",
      });
    }
    setIsKanjiModalOpen(true);
  };

  const handleSaveKanji = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kanjiForm.kanji) {
      alert("Mohon masukkan karakter kanji!");
      return;
    }
    if (!kanjiForm.meaning) {
      alert("Mohon masukkan arti kanji!");
      return;
    }

    const id = editingKanji ? editingKanji.id : `kj_${Date.now()}`;
    const payload: KanjiItem = {
      id,
      kanji: kanjiForm.kanji.trim(),
      onyomi: (kanjiForm.onyomi || "").trim(),
      kunyomi: (kanjiForm.kunyomi || "").trim(),
      meaning: kanjiForm.meaning.trim(),
      level: kanjiForm.level || "N5",
    };

    try {
      const { error } = await supabase.from("kanji").upsert(payload);
      if (error) throw error;

      await db.kanji.put(payload);
      await bumpDataVersion("kanji");
      syncManager.notifyLocalMutation(["kanji"]);

      setKanjiList((prev) => {
        const idx = prev.findIndex((k) => k.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = payload;
          return updated;
        }
        return [payload, ...prev];
      });

      setIsKanjiModalOpen(false);
      showToast(editingKanji ? "✅ Kanji berhasil diperbarui!" : "✅ Kanji baru berhasil ditambahkan!");
    } catch (err: any) {
      alert("Gagal menyimpan ke Supabase: " + err.message);
    }
  };

  // ==========================================
  // HANDLERS: SAVE & DELETE BUNPOU
  // ==========================================
  const handleOpenBunpouModal = (item?: BunpouItem) => {
    if (item) {
      setEditingBunpou(item);
      setBunpouForm({
        ...item,
        examples: item.examples && item.examples.length > 0 ? item.examples : [{ jp: "", id: "" }],
      });
    } else {
      setEditingBunpou(null);
      setBunpouForm({
        title: "",
        meaning: "",
        formula: "",
        explanation: "",
        source: "minna",
        chapter: "Bab 01",
        level: "N5",
        tags: [],
        examples: [{ jp: "", id: "" }],
      });
    }
    setIsBunpouModalOpen(true);
  };

  const handleSaveBunpou = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bunpouForm.title) {
      alert("Mohon masukkan pola tata bahasa!");
      return;
    }
    if (!bunpouForm.meaning) {
      alert("Mohon masukkan arti pola tata bahasa!");
      return;
    }

    const id = editingBunpou ? editingBunpou.id : `bp_${bunpouForm.source}_${Date.now()}`;
    const validExamples = (bunpouForm.examples || []).filter((ex) => ex.jp.trim() || ex.id.trim());

    const payload: BunpouItem = {
      id,
      title: bunpouForm.title.trim(),
      meaning: bunpouForm.meaning.trim(),
      formula: (bunpouForm.formula || "").trim(),
      explanation: (bunpouForm.explanation || "").trim(),
      source: bunpouForm.source || "minna",
      chapter: bunpouForm.chapter || "Bab 01",
      level: bunpouForm.level || "N5",
      tags: bunpouForm.tags || [],
      examples: validExamples,
    };

    try {
      const { error } = await supabase.from("bunpou").upsert(payload);
      if (error) throw error;

      await db.bunpou.put(payload);
      await bumpDataVersion("bunpou");
      syncManager.notifyLocalMutation(["bunpou"]);

      setBunpouList((prev) => {
        const idx = prev.findIndex((b) => b.id === id);
        if (idx >= 0) {
          const updated = [...prev];
          updated[idx] = payload;
          return updated;
        }
        return [payload, ...prev];
      });

      setIsBunpouModalOpen(false);
      showToast(editingBunpou ? "✅ Pola Bunpou berhasil diperbarui!" : "✅ Pola Bunpou baru berhasil ditambahkan!");
    } catch (err: any) {
      alert("Gagal menyimpan ke Supabase: " + err.message);
    }
  };

  // ==========================================
  // CONFIRM DELETE EXECUTION
  // ==========================================
  const executeDelete = async () => {
    const { type, id } = deleteConfirm;
    try {
      if (type === "kotoba") {
        const { error } = await supabase.from("kotoba").delete().eq("id", id);
        if (error) throw error;
        await db.kotoba.delete(id);
        await bumpDataVersion("kotoba");
        syncManager.notifyLocalMutation(["kotoba"]);
        setKotobaList((prev) => prev.filter((k) => k.id !== id));
      } else if (type === "kanji") {
        const { error } = await supabase.from("kanji").delete().eq("id", id);
        if (error) throw error;
        await db.kanji.delete(id);
        await bumpDataVersion("kanji");
        syncManager.notifyLocalMutation(["kanji"]);
        setKanjiList((prev) => prev.filter((k) => k.id !== id));
      } else if (type === "bunpou") {
        const { error } = await supabase.from("bunpou").delete().eq("id", id);
        if (error) throw error;
        await db.bunpou.delete(id);
        await bumpDataVersion("bunpou");
        syncManager.notifyLocalMutation(["bunpou"]);
        setBunpouList((prev) => prev.filter((b) => b.id !== id));
      }

      setDeleteConfirm({ isOpen: false, type: "kotoba", id: "", title: "" });
      showToast("🗑️ Data berhasil dihapus dari cloud & lokal!");
    } catch (err: any) {
      alert("Gagal menghapus data: " + err.message);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 py-4 sm:py-6 animate-fade-in">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-[var(--color-bg-card)] text-[var(--color-text-main)] px-4 py-3 rounded-xl border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[4px_4px_0px_var(--color-shadow-main)] flex items-center gap-2 font-bold text-xs sm:text-sm animate-bounce-in">
          <CheckCircle2 className="w-4 h-4 text-green-500 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Header Admin */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 p-4 rounded-[var(--radius-md)] bg-[var(--color-bg-card)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)]">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse"></span>
            <h1 className="text-xl sm:text-2xl font-black">Admin Master Data</h1>
            <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-btn-text)] font-extrabold border border-[var(--color-border-main)]">
              Live Cloud Sync
            </span>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] mt-0.5">
            Login sebagai: <strong className="text-[var(--color-text-main)]">{adminEmail}</strong>
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="default"
            onClick={loadAllData}
            className="text-xs px-3 py-1.5 font-bold flex items-center gap-1.5"
            title="Muat ulang data dari IndexedDB lokal"
          >
            <RotateCcw className="w-3 h-3" />
            <span>Refresh</span>
          </Button>

          <Button
            variant="danger"
            onClick={handleLogout}
            className="text-xs px-3 py-1.5 font-bold flex items-center gap-1.5 bg-red-500 text-white hover:bg-red-600"
          >
            <LogOut className="w-3 h-3" />
            <span>Logout</span>
          </Button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="grid grid-cols-3 gap-2 mb-4 p-1.5 bg-[var(--color-bg-nav)] rounded-xl border border-[var(--color-border-main)]">
        <button
          onClick={() => {
            setActiveTab("kotoba");
            setKotobaPage(1);
          }}
          className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 ${
            activeTab === "kotoba"
              ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] border border-[var(--color-border-main)]"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
          }`}
        >
          <BookOpen className="w-4 h-4 text-[var(--color-accent)]" />
          <span>Kotoba ({kotobaList.length.toLocaleString()})</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("kanji");
            setKanjiPage(1);
          }}
          className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 ${
            activeTab === "kanji"
              ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] border border-[var(--color-border-main)]"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
          }`}
        >
          <Database className="w-4 h-4 text-[var(--color-accent)]" />
          <span>Kanji ({kanjiList.length.toLocaleString()})</span>
        </button>

        <button
          onClick={() => {
            setActiveTab("bunpou");
            setBunpouPage(1);
          }}
          className={`py-2 px-3 rounded-lg text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 ${
            activeTab === "bunpou"
              ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] border border-[var(--color-border-main)]"
              : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
          }`}
        >
          <Sparkles className="w-4 h-4 text-[var(--color-accent)]" />
          <span>Bunpou ({bunpouList.length.toLocaleString()})</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* SECTION 1: KOTOBA TAB */}
      {/* ============================================================ */}
      {activeTab === "kotoba" && (
        <div className="space-y-4 animate-fade-in">
          {/* Controls: Search, Filters, + Add */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={kotobaSearch}
                onChange={(e) => {
                  setKotobaSearch(e.target.value);
                  setKotobaPage(1);
                }}
                placeholder="Cari kata (Kanji, Kana, Romaji, Arti)..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              {kotobaSearch && (
                <button
                  onClick={() => setKotobaSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Filter Sumber */}
            <select
              value={kotobaSourceFilter}
              onChange={(e) => {
                setKotobaSourceFilter(e.target.value);
                setKotobaPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Sumber</option>
              <option value="minna">Minna no Nihongo</option>
              <option value="irodori_a1">Irodori A1</option>
              <option value="irodori_a2_1">Irodori A2-1</option>
              <option value="irodori_a2_2">Irodori A2-2</option>
              <option value="n3">Sou N3</option>
            </select>

            {/* Filter Bab */}
            <select
              value={kotobaChapterFilter}
              onChange={(e) => {
                setKotobaChapterFilter(e.target.value);
                setKotobaPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Bab</option>
              {kotobaChapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>

            {/* Filter Level */}
            <select
              value={kotobaLevelFilter}
              onChange={(e) => {
                setKotobaLevelFilter(e.target.value);
                setKotobaPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Level</option>
              <option value="N5">N5</option>
              <option value="N4">N4</option>
              <option value="N3">N3</option>
              <option value="A1">A1</option>
              <option value="A2">A2</option>
            </select>

            {/* Button Tambah */}
            <Button
              variant="default"
              onClick={() => handleOpenKotobaModal()}
              className="px-4 py-2 text-xs sm:text-sm font-black bg-[var(--color-accent)] text-[var(--color-btn-text)] shrink-0 flex items-center gap-1.5 shadow-[2px_2px_0px_var(--color-shadow-main)]"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tambah Kotoba</span>
            </Button>
          </div>

          {/* Kotoba Table */}
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] text-[var(--color-text-muted)] font-black text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3">Kata (Kanji / Kana)</th>
                    <th className="py-2.5 px-3">Romaji</th>
                    <th className="py-2.5 px-3">Arti Indonesia</th>
                    <th className="py-2.5 px-3">Sumber & Bab</th>
                    <th className="py-2.5 px-3 text-center">Level</th>
                    <th className="py-2.5 px-3 text-center">Prio</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-main)]/10 font-medium">
                  {paginatedKotoba.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-[var(--color-text-muted)]">
                        Tidak ada kotoba yang cocok dengan pencarian / filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedKotoba.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--color-bg-nav)]/40 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className="font-extrabold jp-text text-sm sm:text-base text-[var(--color-text-main)] block">
                            {item.kanji}
                          </span>
                          <span className="text-[11px] text-[var(--color-text-muted)]">{item.kana}</span>
                        </td>
                        <td className="py-2.5 px-3 text-xs font-mono text-[var(--color-text-muted)]">
                          {item.romaji || "-"}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[var(--color-text-main)]">
                          {item.meaning}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]/20 font-bold block w-fit">
                            {item.source} • {item.chapter}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[var(--color-bg-nav)]">
                            {item.level}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span
                            className={`font-mono text-[10px] font-extrabold px-1.5 py-0.5 rounded ${
                              item.priority === 1
                                ? "bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300"
                                : item.priority === 2
                                ? "bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300"
                                : "bg-gray-100 text-gray-600 dark:bg-gray-800"
                            }`}
                          >
                            P{item.priority}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right shrink-0">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenKotobaModal(item)}
                              className="p-1.5 rounded-md hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] text-[var(--color-text-muted)] transition-colors"
                              title="Edit Kotoba"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                setDeleteConfirm({
                                  isOpen: true,
                                  type: "kotoba",
                                  id: item.id,
                                  title: `${item.kanji} (${item.meaning})`,
                                })
                              }
                              className="p-1.5 rounded-md hover:bg-red-500 hover:text-white text-red-500 transition-colors"
                              title="Hapus Kotoba"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {filteredKotoba.length > itemsPerPage && (
              <div className="p-3 bg-[var(--color-bg-nav)]/40 border-t border-[var(--color-border-main)] flex items-center justify-between text-xs font-bold text-[var(--color-text-muted)]">
                <span>
                  Menampilkan {(kotobaPage - 1) * itemsPerPage + 1} -{" "}
                  {Math.min(kotobaPage * itemsPerPage, filteredKotoba.length)} dari{" "}
                  {filteredKotoba.length} kotoba
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="default"
                    disabled={kotobaPage <= 1}
                    onClick={() => setKotobaPage((p) => Math.max(1, p - 1))}
                    className="p-1 text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="font-mono px-2">
                    Hal {kotobaPage} / {Math.ceil(filteredKotoba.length / itemsPerPage)}
                  </span>
                  <Button
                    variant="default"
                    disabled={kotobaPage >= Math.ceil(filteredKotoba.length / itemsPerPage)}
                    onClick={() => setKotobaPage((p) => p + 1)}
                    className="p-1 text-xs"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 2: KANJI TAB */}
      {/* ============================================================ */}
      {activeTab === "kanji" && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={kanjiSearch}
                onChange={(e) => {
                  setKanjiSearch(e.target.value);
                  setKanjiPage(1);
                }}
                placeholder="Cari kanji (Karakter, Onyomi, Kunyomi, Arti)..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              {kanjiSearch && (
                <button
                  onClick={() => setKanjiSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={kanjiLevelFilter}
              onChange={(e) => {
                setKanjiLevelFilter(e.target.value);
                setKanjiPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Level</option>
              <option value="N5">N5</option>
              <option value="N4">N4</option>
              <option value="N3">N3</option>
              <option value="N2">N2</option>
              <option value="N1">N1</option>
            </select>

            <Button
              variant="default"
              onClick={() => handleOpenKanjiModal()}
              className="px-4 py-2 text-xs sm:text-sm font-black bg-[var(--color-accent)] text-[var(--color-btn-text)] shrink-0 flex items-center gap-1.5 shadow-[2px_2px_0px_var(--color-shadow-main)]"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tambah Kanji</span>
            </Button>
          </div>

          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] text-[var(--color-text-muted)] font-black text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3 text-center">Kanji</th>
                    <th className="py-2.5 px-3">Onyomi (Katakana)</th>
                    <th className="py-2.5 px-3">Kunyomi (Hiragana)</th>
                    <th className="py-2.5 px-3">Arti Indonesia</th>
                    <th className="py-2.5 px-3 text-center">Level</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-main)]/10 font-medium">
                  {paginatedKanji.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[var(--color-text-muted)]">
                        Tidak ada kanji yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedKanji.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--color-bg-nav)]/40 transition-colors">
                        <td className="py-2.5 px-3 text-center">
                          <span className="text-2xl font-black jp-text text-[var(--color-text-main)] block">
                            {item.kanji}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-[var(--color-text-main)]">
                          {item.onyomi || "-"}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs text-[var(--color-text-main)]">
                          {item.kunyomi || "-"}
                        </td>
                        <td className="py-2.5 px-3 font-bold text-[var(--color-text-main)]">
                          {item.meaning}
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-[var(--color-bg-nav)]">
                            {item.level}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right shrink-0">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenKanjiModal(item)}
                              className="p-1.5 rounded-md hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] text-[var(--color-text-muted)] transition-colors"
                              title="Edit Kanji"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                setDeleteConfirm({
                                  isOpen: true,
                                  type: "kanji",
                                  id: item.id,
                                  title: `Kanji ${item.kanji} (${item.meaning})`,
                                })
                              }
                              className="p-1.5 rounded-md hover:bg-red-500 hover:text-white text-red-500 transition-colors"
                              title="Hapus Kanji"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredKanji.length > itemsPerPage && (
              <div className="p-3 bg-[var(--color-bg-nav)]/40 border-t border-[var(--color-border-main)] flex items-center justify-between text-xs font-bold text-[var(--color-text-muted)]">
                <span>
                  Menampilkan {(kanjiPage - 1) * itemsPerPage + 1} -{" "}
                  {Math.min(kanjiPage * itemsPerPage, filteredKanji.length)} dari{" "}
                  {filteredKanji.length} kanji
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="default"
                    disabled={kanjiPage <= 1}
                    onClick={() => setKanjiPage((p) => Math.max(1, p - 1))}
                    className="p-1 text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="font-mono px-2">
                    Hal {kanjiPage} / {Math.ceil(filteredKanji.length / itemsPerPage)}
                  </span>
                  <Button
                    variant="default"
                    disabled={kanjiPage >= Math.ceil(filteredKanji.length / itemsPerPage)}
                    onClick={() => setKanjiPage((p) => p + 1)}
                    className="p-1 text-xs"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SECTION 3: BUNPOU TAB */}
      {/* ============================================================ */}
      {activeTab === "bunpou" && (
        <div className="space-y-4 animate-fade-in">
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
              <input
                type="text"
                value={bunpouSearch}
                onChange={(e) => {
                  setBunpouSearch(e.target.value);
                  setBunpouPage(1);
                }}
                placeholder="Cari pola bunpou (Pola, Rumus, Arti, Penjelasan)..."
                className="w-full pl-9 pr-8 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              />
              {bunpouSearch && (
                <button
                  onClick={() => setBunpouSearch("")}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={bunpouSourceFilter}
              onChange={(e) => {
                setBunpouSourceFilter(e.target.value);
                setBunpouPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Sumber</option>
              <option value="minna">Minna no Nihongo</option>
              <option value="irodori">Irodori</option>
              <option value="n3">Sou N3</option>
            </select>

            <select
              value={bunpouChapterFilter}
              onChange={(e) => {
                setBunpouChapterFilter(e.target.value);
                setBunpouPage(1);
              }}
              className="px-3 py-2 rounded-xl bg-[var(--color-bg-card)] border border-[var(--color-border-main)] text-xs font-bold focus:outline-none cursor-pointer"
            >
              <option value="all">Semua Bab</option>
              {bunpouChapters.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>

            <Button
              variant="default"
              onClick={() => handleOpenBunpouModal()}
              className="px-4 py-2 text-xs sm:text-sm font-black bg-[var(--color-accent)] text-[var(--color-btn-text)] shrink-0 flex items-center gap-1.5 shadow-[2px_2px_0px_var(--color-shadow-main)]"
            >
              <Plus className="w-4 h-4" />
              <span>+ Tambah Pola</span>
            </Button>
          </div>

          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[3px_3px_0px_var(--color-shadow-main)] overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm border-collapse">
                <thead>
                  <tr className="bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] text-[var(--color-text-muted)] font-black text-[11px] uppercase tracking-wider">
                    <th className="py-2.5 px-3">Pola Kalimat</th>
                    <th className="py-2.5 px-3">Rumus Sambungan</th>
                    <th className="py-2.5 px-3">Arti Indonesia</th>
                    <th className="py-2.5 px-3">Sumber & Bab</th>
                    <th className="py-2.5 px-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--color-border-main)]/10 font-medium">
                  {paginatedBunpou.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[var(--color-text-muted)]">
                        Tidak ada pola yang cocok dengan filter.
                      </td>
                    </tr>
                  ) : (
                    paginatedBunpou.map((item) => (
                      <tr key={item.id} className="hover:bg-[var(--color-bg-nav)]/40 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className="font-extrabold jp-text text-sm sm:text-base text-[var(--color-text-main)] block">
                            {item.title}
                          </span>
                          {item.examples && item.examples.length > 0 && (
                            <span className="text-[11px] text-[var(--color-text-muted)] italic block truncate max-w-xs">
                              Ex: {item.examples[0].jp}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-xs font-bold text-[var(--color-text-muted)]">
                          {item.formula || "-"}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-[var(--color-text-main)] max-w-sm">
                          {item.meaning}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]/20 font-bold block w-fit">
                            {item.source} • {item.chapter}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right shrink-0">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => handleOpenBunpouModal(item)}
                              className="p-1.5 rounded-md hover:bg-[var(--color-accent)] hover:text-[var(--color-btn-text)] text-[var(--color-text-muted)] transition-colors"
                              title="Edit Bunpou"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() =>
                                setDeleteConfirm({
                                  isOpen: true,
                                  type: "bunpou",
                                  id: item.id,
                                  title: `Pola ${item.title} (${item.meaning})`,
                                })
                              }
                              className="p-1.5 rounded-md hover:bg-red-500 hover:text-white text-red-500 transition-colors"
                              title="Hapus Bunpou"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {filteredBunpou.length > itemsPerPage && (
              <div className="p-3 bg-[var(--color-bg-nav)]/40 border-t border-[var(--color-border-main)] flex items-center justify-between text-xs font-bold text-[var(--color-text-muted)]">
                <span>
                  Menampilkan {(bunpouPage - 1) * itemsPerPage + 1} -{" "}
                  {Math.min(bunpouPage * itemsPerPage, filteredBunpou.length)} dari{" "}
                  {filteredBunpou.length} pola
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    variant="default"
                    disabled={bunpouPage <= 1}
                    onClick={() => setBunpouPage((p) => Math.max(1, p - 1))}
                    className="p-1 text-xs"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </Button>
                  <span className="font-mono px-2">
                    Hal {bunpouPage} / {Math.ceil(filteredBunpou.length / itemsPerPage)}
                  </span>
                  <Button
                    variant="default"
                    disabled={bunpouPage >= Math.ceil(filteredBunpou.length / itemsPerPage)}
                    onClick={() => setBunpouPage((p) => p + 1)}
                    className="p-1 text-xs"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: TAMBAH / EDIT KOTOBA */}
      {/* ============================================================ */}
      {isKotobaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[6px_6px_0px_var(--color-shadow-main)] w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] flex items-center justify-between">
              <h3 className="font-black text-sm sm:text-base">
                {editingKotoba ? "Edit Kosakata (Kotoba)" : "Tambah Kosakata Baru"}
              </h3>
              <button onClick={() => setIsKotobaModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveKotoba} className="p-4 space-y-3 overflow-y-auto flex-1 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[11px] block mb-1">Kata Jepang (Kanji)</label>
                  <input
                    type="text"
                    required
                    value={kotobaForm.kanji || ""}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, kanji: e.target.value })}
                    placeholder="Contoh: 学校"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-semibold"
                  />
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Cara Baca (Kana / Hiragana)</label>
                  <input
                    type="text"
                    required
                    value={kotobaForm.kana || ""}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, kana: e.target.value })}
                    placeholder="Contoh: がっこう"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[11px] block mb-1">Romaji</label>
                  <input
                    type="text"
                    value={kotobaForm.romaji || ""}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, romaji: e.target.value })}
                    placeholder="Contoh: gakkou"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-mono text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Level JLPT</label>
                  <select
                    value={kotobaForm.level || "N5"}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, level: e.target.value })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  >
                    <option value="N5">N5</option>
                    <option value="N4">N4</option>
                    <option value="N3">N3</option>
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                    <option value="-">-</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Arti Bahasa Indonesia</label>
                <input
                  type="text"
                  required
                  value={kotobaForm.meaning || ""}
                  onChange={(e) => setKotobaForm({ ...kotobaForm, meaning: e.target.value })}
                  placeholder="Contoh: Sekolah"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-semibold"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-[11px] block mb-1">Sumber Buku</label>
                  <select
                    value={kotobaForm.source || "minna"}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, source: e.target.value })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  >
                    <option value="minna">Minna</option>
                    <option value="irodori_a1">Irodori A1</option>
                    <option value="irodori_a2_1">Irodori A2-1</option>
                    <option value="irodori_a2_2">Irodori A2-2</option>
                    <option value="n3">Sou N3</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Bab / Bab Nomor</label>
                  <input
                    type="text"
                    required
                    value={kotobaForm.chapter || "Bab 01"}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, chapter: e.target.value })}
                    placeholder="Contoh: Bab 01"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Prioritas</label>
                  <select
                    value={kotobaForm.priority || 1}
                    onChange={(e) => setKotobaForm({ ...kotobaForm, priority: Number(e.target.value) })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  >
                    <option value={1}>1 - Wajib</option>
                    <option value={2}>2 - Reff</option>
                    <option value={3}>3 - Trash</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]/10">
                <Button type="button" variant="default" onClick={() => setIsKotobaModalOpen(false)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  className="bg-[var(--color-accent)] text-[var(--color-btn-text)] font-extrabold"
                >
                  {editingKotoba ? "Simpan Perubahan" : "Tambahkan Kotoba"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: TAMBAH / EDIT KANJI */}
      {/* ============================================================ */}
      {isKanjiModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[6px_6px_0px_var(--color-shadow-main)] w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] flex items-center justify-between">
              <h3 className="font-black text-sm sm:text-base">
                {editingKanji ? "Edit Karakter Kanji" : "Tambah Kanji Baru"}
              </h3>
              <button onClick={() => setIsKanjiModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveKanji} className="p-4 space-y-3 overflow-y-auto flex-1 text-xs sm:text-sm">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-[11px] block mb-1">Karakter Kanji</label>
                  <input
                    type="text"
                    required
                    maxLength={3}
                    value={kanjiForm.kanji || ""}
                    onChange={(e) => setKanjiForm({ ...kanjiForm, kanji: e.target.value })}
                    placeholder="Contoh: 日"
                    className="w-full p-2 text-center text-xl font-black rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]"
                  />
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Level JLPT</label>
                  <select
                    value={kanjiForm.level || "N5"}
                    onChange={(e) => setKanjiForm({ ...kanjiForm, level: e.target.value })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs mt-1"
                  >
                    <option value="N5">N5</option>
                    <option value="N4">N4</option>
                    <option value="N3">N3</option>
                    <option value="N2">N2</option>
                    <option value="N1">N1</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Onyomi (Katakana)</label>
                <input
                  type="text"
                  value={kanjiForm.onyomi || ""}
                  onChange={(e) => setKanjiForm({ ...kanjiForm, onyomi: e.target.value })}
                  placeholder="Contoh: ニチ、ジツ"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Kunyomi (Hiragana)</label>
                <input
                  type="text"
                  value={kanjiForm.kunyomi || ""}
                  onChange={(e) => setKanjiForm({ ...kanjiForm, kunyomi: e.target.value })}
                  placeholder="Contoh: ひ、-び、-か"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Arti Bahasa Indonesia</label>
                <input
                  type="text"
                  required
                  value={kanjiForm.meaning || ""}
                  onChange={(e) => setKanjiForm({ ...kanjiForm, meaning: e.target.value })}
                  placeholder="Contoh: matahari, hari"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]/10">
                <Button type="button" variant="default" onClick={() => setIsKanjiModalOpen(false)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  className="bg-[var(--color-accent)] text-[var(--color-btn-text)] font-extrabold"
                >
                  {editingKanji ? "Simpan Perubahan" : "Tambahkan Kanji"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: TAMBAH / EDIT BUNPOU */}
      {/* ============================================================ */}
      {isBunpouModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-[var(--color-border-main)] shadow-[6px_6px_0px_var(--color-shadow-main)] w-full max-w-lg max-h-[90vh] flex flex-col overflow-hidden">
            <div className="p-4 bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] flex items-center justify-between">
              <h3 className="font-black text-sm sm:text-base">
                {editingBunpou ? "Edit Pola Bunpou" : "Tambah Pola Bunpou Baru"}
              </h3>
              <button onClick={() => setIsBunpouModalOpen(false)}>
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBunpou} className="p-4 space-y-3 overflow-y-auto flex-1 text-xs sm:text-sm">
              <div>
                <label className="font-bold text-[11px] block mb-1">Judul Pola (Jepang)</label>
                <input
                  type="text"
                  required
                  value={bunpouForm.title || ""}
                  onChange={(e) => setBunpouForm({ ...bunpouForm, title: e.target.value })}
                  placeholder="Contoh: ～てはいけません"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-extrabold text-base"
                />
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Rumus Sambungan</label>
                <input
                  type="text"
                  value={bunpouForm.formula || ""}
                  onChange={(e) => setBunpouForm({ ...bunpouForm, formula: e.target.value })}
                  placeholder="Contoh: Kata Kerja bentuk て + はいけません"
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-mono text-xs font-bold"
                />
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Arti Singkat (Indonesia)</label>
                <input
                  type="text"
                  required
                  value={bunpouForm.meaning || ""}
                  onChange={(e) => setBunpouForm({ ...bunpouForm, meaning: e.target.value })}
                  placeholder="Contoh: Tidak boleh melakukan..."
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-semibold"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-[11px] block mb-1">Sumber</label>
                  <select
                    value={bunpouForm.source || "minna"}
                    onChange={(e) => setBunpouForm({ ...bunpouForm, source: e.target.value })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  >
                    <option value="minna">Minna</option>
                    <option value="irodori">Irodori</option>
                    <option value="n3">Sou N3</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Bab</label>
                  <input
                    type="text"
                    required
                    value={bunpouForm.chapter || "Bab 01"}
                    onChange={(e) => setBunpouForm({ ...bunpouForm, chapter: e.target.value })}
                    placeholder="Contoh: Bab 15"
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  />
                </div>
                <div>
                  <label className="font-bold text-[11px] block mb-1">Level</label>
                  <select
                    value={bunpouForm.level || "N5"}
                    onChange={(e) => setBunpouForm({ ...bunpouForm, level: e.target.value })}
                    className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] font-bold text-xs"
                  >
                    <option value="N5">N5</option>
                    <option value="N4">N4</option>
                    <option value="N3">N3</option>
                    <option value="A1">A1</option>
                    <option value="A2">A2</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-bold text-[11px] block mb-1">Penjelasan Detail (Opsional)</label>
                <textarea
                  rows={2}
                  value={bunpouForm.explanation || ""}
                  onChange={(e) => setBunpouForm({ ...bunpouForm, explanation: e.target.value })}
                  placeholder="Penjelasan konteks pemakaian..."
                  className="w-full p-2 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] text-xs"
                />
              </div>

              {/* Contoh Kalimat */}
              <div className="p-2.5 rounded-lg bg-[var(--color-bg-nav)] border border-[var(--color-border-main)]/20 space-y-2">
                <span className="font-bold text-[11px] uppercase tracking-wider block text-[var(--color-text-muted)]">
                  Contoh Kalimat Utama:
                </span>
                <input
                  type="text"
                  value={bunpouForm.examples?.[0]?.jp || ""}
                  onChange={(e) => {
                    const ex = [...(bunpouForm.examples || [{ jp: "", id: "" }])];
                    ex[0] = { ...ex[0], jp: e.target.value };
                    setBunpouForm({ ...bunpouForm, examples: ex });
                  }}
                  placeholder="Kalimat Jepang: ここでタバコを吸ってはいけません。"
                  className="w-full p-1.5 rounded bg-[var(--color-bg-card)] border border-[var(--color-border-main)]/20 font-medium text-xs"
                />
                <input
                  type="text"
                  value={bunpouForm.examples?.[0]?.id || ""}
                  onChange={(e) => {
                    const ex = [...(bunpouForm.examples || [{ jp: "", id: "" }])];
                    ex[0] = { ...ex[0], id: e.target.value };
                    setBunpouForm({ ...bunpouForm, examples: ex });
                  }}
                  placeholder="Arti Indonesia: Tidak boleh merokok di sini."
                  className="w-full p-1.5 rounded bg-[var(--color-bg-card)] border border-[var(--color-border-main)]/20 font-medium text-xs"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[var(--color-border-main)]/10">
                <Button type="button" variant="default" onClick={() => setIsBunpouModalOpen(false)}>
                  Batal
                </Button>
                <Button
                  type="submit"
                  variant="default"
                  className="bg-[var(--color-accent)] text-[var(--color-btn-text)] font-extrabold"
                >
                  {editingBunpou ? "Simpan Perubahan" : "Tambahkan Pola"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* MODAL: KONFIRMASI HAPUS */}
      {/* ============================================================ */}
      {deleteConfirm.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-red-500 shadow-[6px_6px_0px_var(--color-shadow-main)] w-full max-w-sm p-5 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-red-100 dark:bg-red-950/40 text-red-600 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div>
              <h3 className="font-black text-base">Hapus Data Ini?</h3>
              <p className="text-xs text-[var(--color-text-muted)] mt-1">
                Data <strong className="text-[var(--color-text-main)]">{deleteConfirm.title}</strong> akan dihapus
                permanen dari Supabase dan IndexedDB.
              </p>
            </div>

            <div className="flex items-center justify-center gap-2 pt-2">
              <Button
                variant="default"
                onClick={() => setDeleteConfirm({ isOpen: false, type: "kotoba", id: "", title: "" })}
                className="w-1/2"
              >
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={executeDelete}
                className="w-1/2 bg-red-500 text-white hover:bg-red-600 font-extrabold"
              >
                Ya, Hapus
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
