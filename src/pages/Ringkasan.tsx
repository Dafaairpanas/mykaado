import { useState, useMemo, useEffect } from "react";
import { Link } from "react-router-dom";
import { db } from "@/lib/db";
import { syncManager } from "@/lib/sync";
import { 
  ChevronLeft, 
  Search, 
  X, 
  ChevronDown, 
  ChevronUp,
  Volume2, 
  Sparkles,
  Focus,
  Settings,
  Trash2,
  RotateCcw,
  Download,
  Copy,
  Check,
  FileCode,
  ListFilter
} from "lucide-react";

interface ExampleItem {
  jp: string;
  id: string;
  romaji?: string;
}

interface PatternItem {
  id: string;
  source: string;
  level: string;
  chapter: string;
  pattern: string;
  romaji?: string;
  meaning: string;
  connection?: string;
  explanation?: string;
  notes?: string;
  example?: string;
  example_romaji?: string;
  example_id?: string;
  examples?: ExampleItem[];
  tags?: string[];
}

interface MasterData {
  sources: {
    [key: string]: {
      name: string;
      count: number;
      items: PatternItem[];
    };
  };
  patterns: PatternItem[];
}

export default function RingkasanPage() {
  // Sumber aktif: default "minna" (sesuai instruksi fokus ke 1 folder dulu)
  const [activeSource, setActiveSource] = useState<string>("minna");

  // State data yang bisa dikelola/dihapus oleh user
  const [customData, setCustomData] = useState<{ [source: string]: PatternItem[] }>(() => {
    try {
      const saved = localStorage.getItem("mykaado_ringkasan_custom_data_v2");
      if (saved) return JSON.parse(saved);
    } catch (e) {}

    return {
      minna: [],
      irodori: [],
      n3: [],
    };
  });

  // Simpan perubahan ke localStorage
  const saveCustomData = (newData: { [source: string]: PatternItem[] }) => {
    setCustomData(newData);
    try {
      localStorage.setItem("mykaado_ringkasan_custom_data_v2", JSON.stringify(newData));
    } catch (e) {}
  };

  // Muat data dari Dexie IndexedDB jika tersedia
  useEffect(() => {
    async function loadFromIndexedDb() {
      try {
        let count = await db.bunpou.count();
        if (count === 0) {
          await syncManager.pullAllFromSupabase();
          count = await db.bunpou.count();
        }
        if (count > 0) {
          const allBunpou = await db.bunpou.toArray();
          const grouped: { [source: string]: PatternItem[] } = {
            minna: [],
            irodori: [],
            n3: []
          };
          for (const item of allBunpou) {
            const src = item.source || "minna";
            if (!grouped[src]) grouped[src] = [];
            grouped[src].push({
              id: item.id,
              source: src,
              level: item.level,
              chapter: item.chapter,
              pattern: item.title,
              meaning: item.meaning,
              connection: item.formula,
              explanation: item.explanation,
              examples: item.examples,
              example: item.examples?.[0]?.jp || "",
              example_id: item.examples?.[0]?.id || "",
              tags: item.tags
            });
          }
          setCustomData(grouped);
        }
      } catch (err) {
        console.warn("Gagal memuat bunpou dari IndexedDB:", err);
      }
    }
    try {
      localStorage.removeItem("mykaado_ringkasan_custom_data_v2");
    } catch (e) {}
    loadFromIndexedDb();
  }, []);

  const currentSourceItems: PatternItem[] = customData[activeSource] || [];

  // Filter & Search States
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedChapter, setSelectedChapter] = useState("Semua Bab");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [focusMode, setFocusMode] = useState(true);

  // Kelola Data JSON Modal
  const [isManageModalOpen, setIsManageModalOpen] = useState(false);
  const [manageTab, setManageTab] = useState<"visual" | "json">("visual");
  const [jsonText, setJsonText] = useState("");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);

  // Daftar Bab unik dari sumber aktif
  const chapters = useMemo(() => {
    const set = new Set(currentSourceItems.map((p) => p.chapter).filter(Boolean));
    return ["Semua Bab", ...Array.from(set)];
  }, [currentSourceItems]);

  // Reset expanded ID saat pindah sumber
  useEffect(() => {
    setSelectedChapter("Semua Bab");
    setExpandedId(null);
  }, [activeSource]);

  // Update teks JSON saat modal kelola dibuka
  useEffect(() => {
    if (isManageModalOpen) {
      setJsonText(JSON.stringify(currentSourceItems, null, 2));
      setJsonError(null);
    }
  }, [isManageModalOpen, currentSourceItems]);

  // Filter pola berdasarkan pencarian & bab
  const filteredPatterns = useMemo(() => {
    return currentSourceItems.filter((item) => {
      const matchChapter = selectedChapter === "Semua Bab" || item.chapter === selectedChapter;
      if (!matchChapter) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.pattern.toLowerCase().includes(q) ||
        (item.romaji && item.romaji.toLowerCase().includes(q)) ||
        item.meaning.toLowerCase().includes(q) ||
        (item.example && item.example.toLowerCase().includes(q)) ||
        (item.example_id && item.example_id.toLowerCase().includes(q)) ||
        (item.connection && item.connection.toLowerCase().includes(q))
      );
    });
  }, [currentSourceItems, selectedChapter, searchQuery]);

  // Audio pronunciation
  const playAudio = (text: string) => {
    if (!text || typeof window === "undefined") return;
    window.speechSynthesis.cancel();
    const clean = text.replace(/[〜~]/g, "").trim();
    if (!clean) return;
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = "ja-JP";
    utterance.rate = 0.88;
    window.speechSynthesis.speak(utterance);
  };

  // Toggle ekspansi item
  const handleToggle = (id: string) => {
    if (focusMode) {
      setExpandedId((prev) => (prev === id ? null : id));
    } else {
      setExpandedId((prev) => (prev === id ? null : id));
    }
  };

  // Hapus satu item (seleksi)
  const handleDeleteItem = (idToDelete: string) => {
    const updated = {
      ...customData,
      [activeSource]: currentSourceItems.filter((item) => item.id !== idToDelete),
    };
    saveCustomData(updated);
    if (expandedId === idToDelete) setExpandedId(null);
  };

  // Reset ke data awal bawaan
  const handleResetToDefault = async () => {
    if (confirm("Kembalikan seluruh data ke default awal?")) {
      localStorage.removeItem("mykaado_ringkasan_custom_data_v2");
      const allBunpou = await db.bunpou.toArray();
      const grouped: { [source: string]: PatternItem[] } = {
        minna: [],
        irodori: [],
        n3: []
      };
      for (const item of allBunpou) {
        const src = item.source || "minna";
        if (!grouped[src]) grouped[src] = [];
        grouped[src].push({
          id: item.id,
          source: src,
          level: item.level,
          chapter: item.chapter,
          pattern: item.title,
          meaning: item.meaning,
          connection: item.formula,
          explanation: item.explanation,
          examples: item.examples,
          example: item.examples?.[0]?.jp || "",
          example_id: item.examples?.[0]?.id || "",
          tags: item.tags
        });
      }
      setCustomData(grouped);
    }
  };

  // Simpan hasil edit manual JSON
  const handleSaveJson = () => {
    try {
      const parsed = JSON.parse(jsonText);
      if (!Array.isArray(parsed)) {
        setJsonError("Format data harus berupa Array []!");
        return;
      }
      const updated = {
        ...customData,
        [activeSource]: parsed,
      };
      saveCustomData(updated);
      setJsonError(null);
      setIsManageModalOpen(false);
    } catch (e: any) {
      setJsonError("JSON tidak valid: " + e.message);
    }
  };

  // Download data JSON aktif
  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify(currentSourceItems, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `matome_bunpou_${activeSource}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Salin JSON ke clipboard
  const handleCopyJson = () => {
    navigator.clipboard.writeText(jsonText);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-6 pb-28 pt-4 sm:pt-6">
      {/* Top Header */}
      <div className="mb-4">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] transition-colors mb-2"
        >
          <ChevronLeft className="w-4 h-4" /> Kembali ke Dashboard
        </Link>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Ringkasan Tata Bahasa</h1>
              <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-btn-text)] border border-[var(--color-border-main)]">
                まとめ
              </span>
            </div>
            <p className="text-xs sm:text-sm text-[var(--color-text-muted)] mt-1">
              Catatan ringkas pola bunpou. Klik pada baris untuk fokus mempelajari contoh kalimatnya.
            </p>
          </div>

          {/* Action Bar (Kelola JSON & Mode Fokus) */}
          <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 flex-wrap">
            <button
              onClick={() => setIsManageModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-nav)] text-[var(--color-text-main)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] transition-all active:translate-y-[1px] active:translate-x-[1px]"
              title="Kelola data JSON, seleksi, dan hapus pola yang tidak dibutuhkan"
            >
              <Settings className="w-3.5 h-3.5 text-[var(--color-accent)]" />
              <span>Kelola Data JSON</span>
            </button>

            <button
              onClick={() => setFocusMode(!focusMode)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] transition-all active:translate-y-[1px] active:translate-x-[1px] ${
                focusMode
                  ? "bg-[var(--color-accent)] text-[var(--color-btn-text)]"
                  : "bg-[var(--color-bg-card)] text-[var(--color-text-muted)]"
              }`}
              title="Mode fokus: hanya membuka 1 pola dalam satu waktu"
            >
              <Focus className="w-3.5 h-3.5" />
              <span>Fokus: {focusMode ? "1 Pola" : "Bebas"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Filter Sumber Utama (Minna, Irodori, N3) */}
      <div className="flex items-center gap-2 p-1 bg-[var(--color-bg-nav)] rounded-xl border border-[var(--color-border-main)] mb-3">
        {[
          { id: "minna", label: "Minna no Nihongo", count: (customData.minna || []).length },
          { id: "irodori", label: "Irodori (A1-A2)", count: (customData.irodori || []).length },
          { id: "n3", label: "N3 Bunpou", count: (customData.n3 || []).length },
        ].map((src) => (
          <button
            key={src.id}
            onClick={() => setActiveSource(src.id)}
            className={`flex-1 py-1.5 px-3 rounded-lg text-xs sm:text-sm font-bold transition-all text-center flex items-center justify-center gap-1.5 ${
              activeSource === src.id
                ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] border border-[var(--color-border-main)]"
                : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
            }`}
          >
            <span>{src.label}</span>
            <span className="text-[10px] opacity-60 font-mono">({src.count})</span>
          </button>
        ))}
      </div>

      {/* Search Input & Bab Selector */}
      <div className="flex flex-col sm:flex-row items-center gap-2 mb-3">
        {/* Search */}
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--color-text-muted)]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={`Cari di ${activeSource === "minna" ? "Minna" : activeSource.toUpperCase()} (misal: te kudasai, tolong)...`}
            className="w-full pl-9 pr-9 py-2 rounded-full bg-[var(--color-bg-card)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] text-xs sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1 text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Bab Selector Dropdown */}
        <div className="relative w-full sm:w-auto shrink-0">
          <select
            value={selectedChapter}
            onChange={(e) => setSelectedChapter(e.target.value)}
            className="w-full sm:w-auto px-4 py-2 rounded-full bg-[var(--color-bg-card)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] text-xs font-bold text-[var(--color-text-main)] focus:outline-none cursor-pointer"
          >
            {chapters.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Info Bar */}
      <div className="flex items-center justify-between text-xs font-mono text-[var(--color-text-muted)] mb-2 px-1">
        <span>Sumber: <strong className="text-[var(--color-text-main)]">{activeSource.toUpperCase()}</strong></span>
        <span>Menampilkan <strong>{filteredPatterns.length}</strong> pola</span>
      </div>

      {/* Daftar Kartu Bunpou Berfokus */}
      <div className="space-y-2.5 sm:space-y-3">
        {filteredPatterns.length === 0 ? (
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] p-12 text-center text-[var(--color-text-muted)] shadow-[2px_2px_0px_var(--color-shadow-main)]">
            <p className="font-bold text-sm sm:text-base text-[var(--color-text-main)] mb-1">
              Tidak ada pola yang cocok
            </p>
            <p className="text-xs mb-3">Coba cari kata kunci lain atau pilih Semua Bab.</p>
            <button
              onClick={() => {
                setSearchQuery("");
                setSelectedChapter("Semua Bab");
              }}
              className="px-3.5 py-1.5 rounded-full bg-[var(--color-bg-nav)] text-xs font-bold border border-[var(--color-border-main)] hover:bg-[var(--color-accent)] transition-colors"
            >
              Reset Pencarian
            </button>
          </div>
        ) : (
          filteredPatterns.map((item, idx) => {
            const isExpanded = expandedId === item.id;

            return (
              <div
                key={item.id}
                className={`transition-all duration-150 rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] select-none overflow-hidden ${
                  isExpanded
                    ? "bg-[var(--color-bg-card)] border-l-[6px] border-l-[var(--color-accent)] shadow-[4px_4px_0px_var(--color-shadow-main)]"
                    : "bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-nav)]/40 shadow-[2px_2px_0px_var(--color-shadow-main)] hover:shadow-[3px_3px_0px_var(--color-shadow-main)] hover:-translate-y-0.5"
                }`}
              >
                {/* Header Baris Utama: Bunpou Align Left, Arti Align Right */}
                <div 
                  onClick={() => handleToggle(item.id)}
                  className="p-3.5 sm:p-4 flex items-center justify-between gap-3 cursor-pointer"
                >
                  {/* KIRI (Align Left): Tag Bab + Pola Bunpou Jepang + Romaji */}
                  <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1 max-w-[55%] sm:max-w-[60%]">
                    {/* Chapter / Nomor Tag */}
                    <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] border border-[var(--color-border-main)]/15 shrink-0">
                      {item.chapter || String(idx + 1).padStart(2, "0")}
                    </span>

                    {/* Pola Utama Jepang */}
                    <span
                      className={`jp-text font-black text-base sm:text-lg transition-colors truncate ${
                        isExpanded ? "text-[var(--color-text-main)]" : "text-[var(--color-text-main)]"
                      }`}
                    >
                      {item.pattern}
                    </span>

                    {/* Romaji Badge (jika ada) */}
                    {item.romaji && (
                      <span className="text-[11px] font-mono px-2 py-0.5 rounded-full bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] font-medium border border-[var(--color-border-main)]/15 hidden md:inline-block truncate max-w-[140px]">
                        {item.romaji.replace(/^[~〜]/, "")}
                      </span>
                    )}
                  </div>

                  {/* KANAN (Align Right): Arti Indonesia + Audio + Chevron Panah */}
                  <div className="flex items-center gap-2 sm:gap-3 min-w-0 justify-end ml-auto shrink-0 max-w-[45%] sm:max-w-[50%]">
                    {/* Arti Indonesia: Rata Kanan, Beda Warna, Opacity Lebih Kecil */}
                    <span 
                      className="font-semibold text-xs sm:text-sm text-emerald-600 dark:text-emerald-400 opacity-75 hover:opacity-100 transition-opacity text-right truncate block"
                      title={item.meaning}
                    >
                      {item.meaning}
                    </span>

                    {/* Aksi: Audio Cepat + Chevron Panah */}
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          playAudio(item.pattern);
                        }}
                        className="p-1 sm:p-1.5 rounded-full text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-accent)] transition-colors"
                        title="Dengarkan pelafalan pola"
                      >
                        <Volume2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                      </button>
                      <div
                        className={`p-1 text-[var(--color-text-muted)] transition-transform duration-200 ${
                          isExpanded ? "rotate-180 text-[var(--color-text-main)]" : ""
                        }`}
                      >
                        <ChevronDown className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bagian Turun saat Diklik (Fokus Kalimat, Rumus & Penjelasan) */}
                {isExpanded && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="px-3.5 sm:px-5 pb-4 pt-1 border-t border-dashed border-[var(--color-border-main)]/20 animate-fade-in space-y-3"
                  >
                    {/* Rumus Sambungan */}
                    {item.connection && (
                      <div className="flex items-center gap-2 pt-1 text-xs">
                        <span className="font-bold text-[11px] text-[var(--color-text-muted)] uppercase tracking-wider">
                          Rumus:
                        </span>
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[var(--color-bg-nav)] text-[var(--color-text-main)] border border-[var(--color-border-main)]/20">
                          {item.connection}
                        </span>
                      </div>
                    )}

                    {/* Kotak Pahlawan: Contoh Kalimat */}
                    {item.example && (
                      <div className="bg-[var(--color-bg-nav)]/70 rounded-[var(--radius-sm)] p-3.5 sm:p-4 border border-[var(--color-border-main)]/20 shadow-sm space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[11px] text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5 text-[var(--color-accent)]" /> CONTOH KALIMAT
                          </span>
                          <button
                            type="button"
                            onClick={() => playAudio(item.example || "")}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-bold bg-[var(--color-bg-card)] hover:bg-[var(--color-accent)] text-[var(--color-text-main)] border border-[var(--color-border-main)]/20 transition-colors shadow-xs"
                            title="Putar audio contoh kalimat"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                            <span>Audio</span>
                          </button>
                        </div>

                        {/* Teks Jepang Besar */}
                        <div className="jp-text font-extrabold text-base sm:text-xl text-[var(--color-text-main)] leading-relaxed tracking-wide pt-0.5">
                          {item.example}
                        </div>

                        {/* Romaji */}
                        {item.example_romaji && (
                          <div className="font-mono text-xs sm:text-sm text-[var(--color-text-muted)]">
                            {item.example_romaji}
                          </div>
                        )}

                        {/* Arti Indonesia */}
                        {item.example_id && (
                          <div className="pt-1 text-xs sm:text-sm font-semibold text-[var(--color-text-main)] opacity-90 border-t border-[var(--color-border-main)]/10">
                            &ldquo;{item.example_id}&rdquo;
                          </div>
                        )}
                      </div>
                    )}

                    {/* Penjelasan Detail (jika ada) */}
                    {item.explanation && (
                      <div className="text-xs text-[var(--color-text-muted)] leading-relaxed bg-[var(--color-bg-card)] p-2.5 rounded border border-[var(--color-border-main)]/10">
                        <strong className="text-[var(--color-text-main)]">Penjelasan: </strong>
                        {item.explanation}
                      </div>
                    )}

                    {/* Tombol Tutup Detail di bagian bawah */}
                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => setExpandedId(null)}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] px-2.5 py-1 rounded-full border border-[var(--color-border-main)]/20 transition-colors"
                        title="Tutup detail pola ini"
                      >
                        <ChevronUp className="w-3.5 h-3.5" />
                        <span>Tutup Detail</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Modal Kelola Data JSON / Seleksi Hapus */}
      {isManageModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-[var(--color-bg-card)] rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] shadow-[6px_6px_0px_var(--color-shadow-main)] w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden">
            {/* Modal Header */}
            <div className="px-5 py-3.5 bg-[var(--color-bg-nav)] border-b border-[var(--color-border-main)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[var(--color-accent)]" />
                <h3 className="font-extrabold text-base">Kelola Data JSON ({activeSource.toUpperCase()})</h3>
              </div>
              <button
                onClick={() => setIsManageModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-text-muted)] hover:text-[var(--color-text-main)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Modal Tabs */}
            <div className="flex border-b border-[var(--color-border-main)] bg-[var(--color-bg-card)]">
              <button
                onClick={() => setManageTab("visual")}
                className={`flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 border-r border-[var(--color-border-main)] transition-colors ${
                  manageTab === "visual"
                    ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] border-b-2 border-b-[var(--color-accent)]"
                    : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)]"
                }`}
              >
                <ListFilter className="w-3.5 h-3.5" />
                <span>Seleksi & Hapus Item ({currentSourceItems.length})</span>
              </button>

              <button
                onClick={() => setManageTab("json")}
                className={`flex-1 py-2.5 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors ${
                  manageTab === "json"
                    ? "bg-[var(--color-bg-card)] text-[var(--color-text-main)] border-b-2 border-b-[var(--color-accent)]"
                    : "bg-[var(--color-bg-nav)] text-[var(--color-text-muted)]"
                }`}
              >
                <FileCode className="w-3.5 h-3.5" />
                <span>Editor & Export JSON</span>
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-4 overflow-y-auto flex-1">
              {manageTab === "visual" ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)] pb-2 border-b border-[var(--color-border-main)]/15">
                    <span>
                      Klik <strong>Hapus</strong> pada pola yang tidak perlu ditampilkan di ringkasan:
                    </span>
                    <button
                      onClick={handleResetToDefault}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)] hover:underline"
                    >
                      <RotateCcw className="w-3 h-3" /> Pulihkan Default
                    </button>
                  </div>

                  <div className="divide-y divide-[var(--color-border-main)]/15 max-h-[50vh] overflow-y-auto">
                    {currentSourceItems.map((item) => (
                      <div
                        key={item.id}
                        className="py-2 flex items-center justify-between gap-3 text-xs hover:bg-[var(--color-bg-nav)]/40 px-2 rounded"
                      >
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="font-mono text-[10px] text-[var(--color-text-muted)] shrink-0">
                            {item.chapter}
                          </span>
                          <span className="jp-text font-bold text-sm text-[var(--color-text-main)] truncate">
                            {item.pattern}
                          </span>
                          <span className="text-[var(--color-text-muted)] truncate">
                            = {item.meaning}
                          </span>
                        </div>
                        <button
                          onClick={() => handleDeleteItem(item.id)}
                          className="p-1 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors shrink-0"
                          title="Hapus pola ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
                    <span>Data JSON aktif dapat Anda edit langsung atau salin/download:</span>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleCopyJson}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] text-xs font-bold border border-[var(--color-border-main)] transition-colors"
                      >
                        {copySuccess ? <Check className="w-3 h-3 text-green-600" /> : <Copy className="w-3 h-3" />}
                        <span>{copySuccess ? "Tersalin!" : "Salin JSON"}</span>
                      </button>

                      <button
                        onClick={handleDownloadJson}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[var(--color-bg-nav)] hover:bg-[var(--color-accent)] text-xs font-bold border border-[var(--color-border-main)] transition-colors"
                      >
                        <Download className="w-3 h-3" />
                        <span>Unduh File</span>
                      </button>
                    </div>
                  </div>

                  {jsonError && (
                    <div className="p-2 text-xs text-red-600 bg-red-50 dark:bg-red-950/30 rounded border border-red-300">
                      {jsonError}
                    </div>
                  )}

                  <textarea
                    value={jsonText}
                    onChange={(e) => setJsonText(e.target.value)}
                    className="w-full h-80 p-3 font-mono text-xs rounded bg-[var(--color-bg-nav)] border border-[var(--color-border-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)] leading-relaxed resize-none"
                    spellCheck={false}
                  />

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      onClick={() => setIsManageModalOpen(false)}
                      className="px-4 py-1.5 rounded-full text-xs font-bold bg-[var(--color-bg-nav)] hover:bg-[var(--color-border-main)]/20"
                    >
                      Batal
                    </button>
                    <button
                      onClick={handleSaveJson}
                      className="px-4 py-1.5 rounded-full text-xs font-bold bg-[var(--color-accent)] text-[var(--color-btn-text)] border border-[var(--color-border-main)] shadow-[2px_2px_0px_var(--color-shadow-main)] active:translate-y-[1px]"
                    >
                      Simpan Perubahan JSON
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
