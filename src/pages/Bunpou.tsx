import { useState, useEffect, useMemo, Suspense } from "react";
import { useNavigate, useSearchParams, useLocation } from "react-router-dom";
import { Search, ChevronLeft, Eye, Layers } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Toggle } from "@/components/ui/toggle";
import { Card } from "@/components/ui/card";
import { BUNPOU_SOURCES, fetchSelectedDecks, type DeckSource } from "@/lib/data-loader";
import { matchesJapaneseSearch } from "@/lib/japanese-search";
import { db } from "@/lib/db";
import { syncManager } from "@/lib/sync";
import type { BunpouItem } from "@/types";

function BunpouContent() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const location = useLocation();

  // Navigation State
  const [activeTab, setActiveTab] = useState<string>("minna");
  const selectedChapterId = searchParams.get("chapter");

  const setSelectedChapterId = (id: string | null) => {
    const params = new URLSearchParams(searchParams.toString());
    if (id) {
      params.set("chapter", id);
    } else {
      params.delete("chapter");
    }
    navigate(`${location.pathname}?${params.toString()}`);
  };
  
  // Data State
  const [chapterData, setChapterData] = useState<BunpouItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  
  // Display Settings State
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [showFormula, setShowFormula] = useState(true);
  const [showMeaning, setShowMeaning] = useState(true);
  const [showExamples, setShowExamples] = useState(true);

  // Derive sources for the active tab (e.g. merging Irodori A1, A2-1, A2-2)
  const getActiveSources = (): DeckSource[] => {
    if (activeTab === "irodori") return BUNPOU_SOURCES.filter(s => s.id.startsWith("bunpou_irodori"));
    if (activeTab === "minna") return BUNPOU_SOURCES.filter(s => s.id === "bunpou_minna");
    if (activeTab === "n3") return BUNPOU_SOURCES.filter(s => s.id === "bunpou_n3");
    return [];
  };
  const activeSources = getActiveSources();

  // Ensure active tab has data, if not default to the first one available
  useEffect(() => {
    if (activeSources.length === 0 && BUNPOU_SOURCES.length > 0) {
      const firstId = BUNPOU_SOURCES[0].id;
      setActiveTab(firstId.startsWith("bunpou_irodori") ? "irodori" : firstId.replace("bunpou_", ""));
    }
  }, [activeTab, activeSources]);

  // Load detailed chapter data when a chapter is selected
  useEffect(() => {
    if (!selectedChapterId) {
      setChapterData([]);
      return;
    }
    
    async function loadChapter() {
      setIsLoading(true);
      try {
        let count = await db.bunpou.count();
        if (count === 0) {
          await syncManager.pullBunpou();
        }
        const items = await fetchSelectedDecks([selectedChapterId!]);
        setChapterData(items as BunpouItem[] || []);
      } catch (e) {
        console.error(e);
      }
      setIsLoading(false);
    }
    loadChapter();
  }, [selectedChapterId]);

  // Find the label for the currently selected chapter
  const currentChapterInfo = useMemo(() => {
    if (!selectedChapterId) return null;
    for (const source of BUNPOU_SOURCES) {
      const ch = source.chapters.find(c => c.id === selectedChapterId);
      if (ch) return { title: source.title, label: ch.label };
    }
    return null;
  }, [selectedChapterId]);

  const filteredData = useMemo(() => {
    if (!searchQuery.trim()) return chapterData;
    const q = searchQuery.trim();
    return chapterData.filter(item => matchesJapaneseSearch(item, q));
  }, [chapterData, searchQuery]);

  // View: LIST OF CHAPTERS
  if (!selectedChapterId) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 pb-20 pt-4">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-10 gap-6">
          <div>
            <h1 className="text-3xl font-extrabold mb-2">Tata Bahasa (Bunpou)</h1>
            <p className="text-[var(--color-text-muted)] font-medium">Referensi tata bahasa berdasarkan bab</p>
          </div>
          
          <div className="flex flex-wrap items-center gap-3 self-start md:self-auto max-w-full">
            {(activeTab === "minna" || activeTab === "irodori") && (
              <Button
                variant="primary"
                onClick={() => navigate(`/bunpou/flashcard?source=${activeTab}`)}
                className="rounded-full font-extrabold text-sm px-5 h-10 shadow-[2px_2px_0px_var(--color-shadow-main)]"
              >
                <Layers className="w-4 h-4" />
                Flashcard
              </Button>
            )}

            <div className="flex gap-2 bg-[var(--color-bg-nav)] p-1.5 rounded-full border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] overflow-x-auto max-w-full hide-scrollbar">
              <button
                onClick={() => setActiveTab("minna")}
                className={`px-5 py-2 rounded-full font-bold text-sm transition-all whitespace-nowrap ${activeTab === "minna" ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]" : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-card)]"}`}
              >
                Minna
              </button>
              <button
                onClick={() => setActiveTab("irodori")}
                className={`px-5 py-2 rounded-full font-bold text-sm transition-all whitespace-nowrap ${activeTab === "irodori" ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]" : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-card)]"}`}
              >
                Irodori
              </button>
              <button
                onClick={() => setActiveTab("n3")}
                className={`px-5 py-2 rounded-full font-bold text-sm transition-all whitespace-nowrap ${activeTab === "n3" ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)] shadow-[2px_2px_0px_var(--color-shadow-main)]" : "text-[var(--color-text-muted)] hover:text-[var(--color-text-main)] hover:bg-[var(--color-bg-card)]"}`}
              >
                Sou N3
              </button>
            </div>
          </div>
        </div>
        
        {/* Chapters Grid */}
        <div className="flex flex-col gap-10">
          {activeSources.map(source => (
            <div key={source.id}>
              <div className="flex items-center gap-4 mb-5">
                <div className="w-1.5 h-6 bg-[var(--color-text-main)] rounded-full"></div>
                <h2 className="text-xl font-extrabold">{source.title}</h2>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-7 gap-3">
                {source.chapters.map(chapter => (
                  <button
                    key={chapter.id}
                    onClick={() => { setSelectedChapterId(chapter.id); setSearchQuery(""); }}
                    className="py-3 px-2 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-center font-bold text-sm hover:translate-y-[-2px] hover:shadow-[3px_3px_0px_var(--color-shadow-main)] transition-all flex flex-col items-center justify-center gap-1"
                  >
                    <span>{chapter.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  // View: CHAPTER DETAIL
  return (
    <div className="max-w-[1200px] mx-auto px-4 pb-20 pt-4">
      {/* Detail Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8 gap-4">
        <div className="flex items-center gap-4 w-full md:w-auto">
          <Button variant="default" size="sm" onClick={() => setSelectedChapterId(null)} className="h-10 shrink-0">
            <ChevronLeft className="w-5 h-5 mr-1" /> Pilih Bab
          </Button>
          <div className="flex items-center gap-3">
            <h1 className="text-xl md:text-2xl font-extrabold uppercase line-clamp-1">{currentChapterInfo?.title} {currentChapterInfo?.label}</h1>
            <span className="px-3 py-1 bg-[var(--color-bg-nav)] text-[var(--color-text-muted)] rounded-full text-xs font-bold border-[1px] border-solid border-[var(--color-border-main)] shrink-0">
              {chapterData.length} pola
            </span>
          </div>
        </div>
        
        {/* Dropdown & Flashcard shortcut */}
        <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
          {!selectedChapterId.startsWith("bp_n3_") && (
            <Button
              variant="primary"
              onClick={() =>
                navigate(
                  `/bunpou/flashcard?source=${
                    selectedChapterId.startsWith("bp_irodori") ? "irodori" : "minna"
                  }&chapter=${selectedChapterId}`
                )
              }
              className="h-10 px-4 font-extrabold text-sm shrink-0 shadow-[2px_2px_0px_var(--color-shadow-main)]"
            >
              <Layers className="w-4 h-4" />
              Flashcard
            </Button>
          )}
           <select 
             className="w-full md:w-auto px-4 py-2.5 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] font-bold text-sm outline-none cursor-pointer focus:shadow-[2px_2px_0px_var(--color-shadow-main)]"
             value={selectedChapterId}
             onChange={(e) => setSelectedChapterId(e.target.value)}
           >
             {BUNPOU_SOURCES.map(source => (
                <optgroup key={source.id} label={source.title}>
                  {source.chapters.map(ch => (
                    <option key={ch.id} value={ch.id}>{ch.label}</option>
                  ))}
                </optgroup>
             ))}
           </select>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative mb-6">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-[var(--color-text-muted)]" />
        <input 
          type="text" 
          placeholder="Cari pola, arti, atau penjelasan..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-12 pr-4 py-4 rounded-[var(--radius-md)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] font-medium outline-none focus:shadow-[4px_4px_0px_var(--color-shadow-main)] transition-shadow"
        />
      </div>

      {/* Grammar Points List */}
      <div className="space-y-6">
        {isLoading ? (
          <div className="py-20 text-center font-bold animate-pulse">Memuat data...</div>
        ) : filteredData.length === 0 ? (
          <div className="py-20 text-center font-bold text-[var(--color-text-muted)]">Tidak ada pola yang cocok dengan "{searchQuery}"</div>
        ) : (
          filteredData.map((item, idx) => (
            <Card key={idx} className="p-5 md:p-6 bg-[var(--color-bg-card)] transition-colors group relative overflow-hidden">
              <h3 className="text-xl md:text-2xl font-normal mb-3 jp-text relative z-10">{item.title}</h3>
              
              {(item.formula_template || item.formula) && (
                <div className={`inline-block px-3 py-1.5 bg-[var(--color-bg-main)] text-[var(--color-text-main)] font-bold font-mono text-sm rounded-[var(--radius-sm)] mb-4 border-[length:var(--bw-sm)] border-solid border-[var(--color-accent)] shadow-[2px_2px_0px_var(--color-accent)] relative z-10 transition-all whitespace-pre-wrap ${!showFormula && "blur-sm opacity-30 select-none hover:blur-none hover:opacity-100"}`}>
                  {item.formula_template || item.formula}
                </div>
              )}
              
              <div className={`text-[var(--color-text-muted)] mb-5 font-medium relative z-10 transition-all whitespace-pre-wrap ${!showMeaning && "blur-sm opacity-30 select-none hover:blur-none hover:opacity-100"}`}>
                <p>{item.meaning}</p>
                {(item.ui_notes || item.explanation) && (
                  <div className="mt-4 text-sm md:text-base italic border-l-4 border-[var(--color-accent)] pl-4 text-left whitespace-pre-wrap">
                    {item.ui_notes || item.explanation}
                  </div>
                )}
              </div>
              
              {item.examples && item.examples.length > 0 && (
                <div className={`bg-[var(--color-bg-nav)] p-4 rounded-[var(--radius-md)] border-l-[4px] border-[var(--color-accent)] relative z-10 transition-all ${!showExamples && "blur-sm opacity-30 select-none hover:blur-none hover:opacity-100"}`}>
                  <h4 className="text-xs font-bold uppercase text-[var(--color-text-muted)] mb-3 tracking-wider">Contoh Penggunaan:</h4>
                  <div className="space-y-3">
                    {item.examples.map((ex, exIdx) => (
                      <div key={exIdx}>
                        <p className="jp-text font-normal text-lg">{ex.jp}</p>
                        <p className="text-sm text-[var(--color-text-muted)] mt-1">{ex.id}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          ))
        )}
      </div>

      {/* Floating Action Button for Settings */}
      <button 
        onClick={() => setIsSettingsOpen(true)}
        className="fixed bottom-6 right-6 md:bottom-10 md:right-10 w-14 h-14 bg-[var(--color-accent)] text-[var(--color-bg-main)] rounded-full border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] flex items-center justify-center shadow-[4px_4px_0px_var(--color-shadow-main)] hover:translate-y-[2px] hover:translate-x-[2px] hover:shadow-[2px_2px_0px_var(--color-shadow-main)] transition-all z-50"
      >
        <Eye className="w-6 h-6 text-[#111]" />
      </button>

      {/* Settings Modal */}
      <Modal isOpen={isSettingsOpen} onClose={() => setIsSettingsOpen(false)} title="Pengaturan Tampilan">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-[var(--color-text-muted)] font-medium mb-2">Sembunyikan bagian tertentu untuk melatih ingatan Anda. Arahkan kursor atau ketuk area yang diburamkan untuk mengintip kembali.</p>
          <div className="flex items-center justify-between p-3 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] rounded-[var(--radius-sm)] bg-[var(--color-bg-nav)]">
            <span className="font-bold">Tampilkan Pola Formula</span>
            <Toggle pressed={showFormula} onPressedChange={setShowFormula} className="py-1 h-auto text-sm">Pola</Toggle>
          </div>
          <div className="flex items-center justify-between p-3 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] rounded-[var(--radius-sm)] bg-[var(--color-bg-nav)]">
            <span className="font-bold">Tampilkan Arti & Penjelasan</span>
            <Toggle pressed={showMeaning} onPressedChange={setShowMeaning} className="py-1 h-auto text-sm">Arti</Toggle>
          </div>
          <div className="flex items-center justify-between p-3 border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] rounded-[var(--radius-sm)] bg-[var(--color-bg-nav)]">
            <span className="font-bold">Tampilkan Contoh Kalimat</span>
            <Toggle pressed={showExamples} onPressedChange={setShowExamples} className="py-1 h-auto text-sm">Contoh</Toggle>
          </div>
        </div>
      </Modal>

    </div>
  );
}

export default function BunpouPage() {
  return (
    <Suspense fallback={<div className="flex items-center justify-center min-h-screen text-xl font-bold">Memuat...</div>}>
      <BunpouContent />
    </Suspense>
  );
}
