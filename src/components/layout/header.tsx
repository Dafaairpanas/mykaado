import { useState, useEffect } from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Logo } from "@/components/ui/logo";
import { db } from "@/lib/db";

import { RotateCcw, Moon, Sun, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

export function Header() {
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const pathname = location.pathname;
  const rawFilter = searchParams.get("filter") || "minna";
  const filter = (rawFilter === "sswpm" || rawFilter === "ssw-pm") ? "custom" : rawFilter;
  const isSetupPage = pathname === "/flashcard/setup";
  const isCustomSetupPage = pathname === "/anki";
  const isFlashcardPage = pathname === "/flashcard";
  const isStudyPage = isFlashcardPage || pathname.endsWith("/study");

  const [isDark, setIsDark] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [isMuted, setIsMuted] = useState(() => localStorage.getItem("mykaado_flashcard_muted") === "true");

  useEffect(() => {
    setMounted(true);
    setIsDark(document.documentElement.getAttribute('data-theme') === 'dark');
  }, []);

  const toggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    localStorage.setItem("mykaado_flashcard_muted", String(nextMuted));
    window.dispatchEvent(new CustomEvent("flashcard-mute-toggle", { detail: { isMuted: nextMuted } }));
  };

  const toggleTheme = () => {
    const isCurrentlyDark = document.documentElement.getAttribute('data-theme') === 'dark';
    
    if (isCurrentlyDark) {
      document.documentElement.setAttribute('data-theme', 'light');
      document.documentElement.setAttribute('data-style', 'neobrutalism');
      document.documentElement.setAttribute('data-color', 'matcha');
      document.documentElement.classList.remove('dark');
      
      localStorage.setItem('theme', 'light');
      localStorage.setItem('style', 'neobrutalism');
      localStorage.setItem('color', 'matcha');
      if (typeof setIsDark === 'function') setIsDark(false);
    } else {
      document.documentElement.setAttribute('data-theme', 'dark');
      document.documentElement.setAttribute('data-style', 'modern');
      document.documentElement.setAttribute('data-color', 'crimson');
      document.documentElement.classList.add('dark');
      
      localStorage.setItem('theme', 'dark');
      localStorage.setItem('style', 'modern');
      localStorage.setItem('color', 'crimson');
      if (typeof setIsDark === 'function') setIsDark(true);
    }
  };
  return (
    <header className="sticky top-0 z-50 bg-[var(--color-bg-main)] border-b-[var(--bw-sm)] border-[var(--color-border-main)] transition-colors duration-300">
      <div className="w-full max-w-[1100px] mx-auto px-4 md:px-6 h-14 md:h-16 flex items-center justify-between">
        
        <div className="flex items-center gap-4 md:gap-8">
          <Link to="/" className="font-extrabold text-lg md:text-xl tracking-tight flex items-center gap-2 cursor-pointer group">
            <Logo className="w-7 h-7 md:w-8 md:h-8 text-[var(--color-accent)] transition-transform group-hover:scale-110" />
            MyKaado
          </Link>
        </div>

        <div className="flex items-center gap-4">
          {isSetupPage && (
            <div className="hidden md:flex bg-[var(--color-bg-card)] rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] p-1 shadow-[2px_2px_0px_var(--color-shadow-main)]">
              {(["minna", "irodori", "n3", "kanji", "custom"] as const).map(tab => (
                <Link
                  key={tab}
                  to={`?filter=${tab}`}
                  className={`px-4 py-1.5 rounded-[var(--radius-sm)] font-bold text-sm transition-colors ${
                    filter === tab 
                      ? "bg-[var(--color-text-main)] text-[var(--color-bg-main)]" 
                      : "hover:bg-[var(--color-bg-nav)] text-[var(--color-text-muted)]"
                  }`}
                >
                  {tab === "kanji" ? "Kanji" : tab === "n3" ? "Sou N3" : tab === "custom" ? "Custom" : tab.charAt(0).toUpperCase() + tab.slice(1)}
                </Link>
              ))}
            </div>
          )}
          {(isSetupPage || isCustomSetupPage) && (
            <button 
              onClick={async () => {
                const isCustom = pathname === "/anki" || (isSetupPage && filter === "custom");
                const message = isCustom
                  ? "Yakin ingin mereset semua progress hafalan Custom Flashcard?\n\n(Catatan: Deck dan Kotoba Anda TIDAK akan terhapus, hanya status hafalan yang direset kembali ke awal)"
                  : "Yakin ingin mereset semua progress hafalan (Reset Data)?\n\n(Catatan: Riwayat Kotoba TIDAK akan terhapus dan tetap tersimpan)";

                if (window.confirm(message)) {
                  if (isCustom) {
                    const customCards = await db.custom_cards.toArray();
                    const ids = customCards.map(c => c.id);
                    await db.progress.where('card_id').anyOf(ids).delete();
                  } else {
                    await db.progress.clear();
                  }
                  window.location.reload();
                }
              }}
              className="flex items-center gap-2 p-2 md:px-3 md:py-1.5 rounded-full text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] transition-colors text-red-500 font-bold text-sm" 
              title="Reset Data"
            >
              <RotateCcw className="w-5 h-5 md:w-4 md:h-4" />
              <span className="hidden md:inline">Reset Data</span>
            </button>
          )}
          {isStudyPage && mounted && (
            <button
              onClick={toggleMute}
              className="p-2 rounded-full text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] transition-colors"
              title="Toggle Sound"
            >
              {isMuted ? <VolumeX className="w-5 h-5 text-red-500" /> : <Volume2 className="w-5 h-5" />}
            </button>
          )}
          {mounted && (
            <button 
              onClick={toggleTheme} 
              className="p-2 rounded-full text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)] transition-colors" 
              title="Toggle Theme"
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          )}
        </div>

      </div>
    </header>
  );
}
