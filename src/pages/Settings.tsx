import { useState, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { db } from "@/lib/db";
import { syncManager, type SyncEngineStatus } from "@/lib/sync";
import { Volume2, Check, WifiOff, Globe, Sparkles, Play, ChevronDown, Zap, Trash2, Database, RefreshCw } from "lucide-react";
import {
  TTS_CHARACTERS,
  loadTTSConfig,
  saveTTSConfig,
  getAvailableJapaneseVoices,
  subscribeVoicesChanged,
  speakJapanese,
  prefetchJapaneseAudio,
  warmupSpeechEngine,
  getAudioCacheStats,
  clearAudioCache,
  isSpeechSupported,
  type TTSConfig,
  type TTSEngineMode,
  type JapaneseVoiceInfo,
} from "@/lib/tts";

const COLORS = [
  { id: "matcha", label: "Matcha", hex: "#C0D684" },
  { id: "lime", label: "Lime", hex: "#A0D468" },
  { id: "green", label: "Green", hex: "#89D99D" },
  { id: "teal", label: "Teal", hex: "#38B2AC" },
  { id: "cyan", label: "Cyan", hex: "#0BC5EA" },
  { id: "blue", label: "Blue", hex: "#7BB4F0" },
  { id: "indigo", label: "Indigo", hex: "#667EEA" },
  { id: "purple", label: "Purple", hex: "#C4B5FD" },
  { id: "violet", label: "Violet", hex: "#B794F4" },
  { id: "pink", label: "Pink", hex: "#F9A8D4" },
  { id: "sakura", label: "Sakura", hex: "#FFB7B2" },
  { id: "rose", label: "Rose", hex: "#F56565" },
  { id: "crimson", label: "Crimson", hex: "#FF5A5F" },
  { id: "orange", label: "Orange", hex: "#F0A07B" },
  { id: "amber", label: "Amber", hex: "#F6AD55" },
  { id: "yellow", label: "Yellow", hex: "#FFD54F" }
];

export default function SettingsPage() {
  const [theme, setTheme] = useState("light");
  const [style, setStyle] = useState("neobrutalism");
  const [color, setColor] = useState("matcha");

  // TTS Settings State
  const [ttsConfig, setTtsConfig] = useState<TTSConfig>(loadTTSConfig);
  const [jaVoices, setJaVoices] = useState<JapaneseVoiceInfo[]>([]);
  const [playingCharId, setPlayingCharId] = useState<string | null>(null);
  const [customTestText, setCustomTestText] = useState("明日の朝、七時に起きます。");
  const [showOfflineGuide, setShowOfflineGuide] = useState(false);
  const [cacheStats, setCacheStats] = useState<{ count: number; totalBytes: number }>({ count: 0, totalBytes: 0 });
  const [isCachingSamples, setIsCachingSamples] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncEngineStatus>(() => syncManager.getStatus());

  const refreshCacheStats = async () => {
    const stats = await getAudioCacheStats();
    setCacheStats(stats);
  };

  useEffect(() => {
    // Load initial from html element attributes
    setTheme(document.documentElement.getAttribute("data-theme") || "light");
    setStyle(document.documentElement.getAttribute("data-style") || "neobrutalism");
    setColor(document.documentElement.getAttribute("data-color") || "matcha");

    // Load available Japanese voices (and subscribe for async Chromium loading)
    const refreshVoices = () => setJaVoices(getAvailableJapaneseVoices());
    refreshVoices();
    const unsub = subscribeVoicesChanged(refreshVoices);

    void refreshCacheStats();
    warmupSpeechEngine();
    void syncManager.refreshLocalCounts();
    const unsubSync = syncManager.subscribe(setSyncStatus);

    // Pre-cache all 6 character samples in background so "Tes Suara" feels 0ms instant
    if (loadTTSConfig().engine === "neural" && navigator.onLine) {
      Promise.all(
        TTS_CHARACTERS.map((ch) =>
          prefetchJapaneseAudio([ch.sampleText], {
            characterId: ch.id,
            rateMultiplier: loadTTSConfig().rateMultiplier,
            engine: "neural",
          })
        )
      )
        .then(() => refreshCacheStats())
        .catch(() => {});
    }

    return () => {
      unsub();
      unsubSync();
    };
  }, []);

  const updateTTS = (patch: Partial<TTSConfig>) => {
    setTtsConfig((prev) => {
      const next = { ...prev, ...patch };
      saveTTSConfig(next);
      return next;
    });
  };

  const handleTestCharacter = (charId: string, sampleText: string) => {
    setPlayingCharId(charId);
    speakJapanese(sampleText, {
      engine: ttsConfig.engine,
      characterId: charId,
      preferredVoiceURI: ttsConfig.preferredVoiceURI,
      rateMultiplier: ttsConfig.rateMultiplier,
      ignoreMute: true,
      onEnd: () => {
        setPlayingCharId((curr) => (curr === charId ? null : curr));
        void refreshCacheStats();
      },
      onError: () => setPlayingCharId((curr) => (curr === charId ? null : curr)),
    });
  };

  const handlePrecacheSamples = async () => {
    if (isCachingSamples) return;
    setIsCachingSamples(true);
    try {
      await Promise.all(
        TTS_CHARACTERS.map((ch) =>
          prefetchJapaneseAudio([ch.sampleText], {
            characterId: ch.id,
            rateMultiplier: ttsConfig.rateMultiplier,
            engine: "neural",
          })
        )
      );
      await refreshCacheStats();
    } finally {
      setIsCachingSamples(false);
    }
  };

  const handleClearAudioCache = async () => {
    await clearAudioCache();
    await refreshCacheStats();
  };

  const offlineVoiceCount = jaVoices.filter((v) => v.localService).length;
  const speechAvailable = isSpeechSupported();

  const changeTheme = (newTheme: string) => {
    setTheme(newTheme);
    localStorage.setItem("theme", newTheme);
    document.documentElement.setAttribute("data-theme", newTheme);
    if (newTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    
    // Switch to default color for theme if user hasn't customized it
    if (!localStorage.getItem("color")) {
      const defaultColor = newTheme === "dark" ? "crimson" : "matcha";
      setColor(defaultColor);
      document.documentElement.setAttribute("data-color", defaultColor);
    }
  };

  const changeStyle = (newStyle: string) => {
    setStyle(newStyle);
    localStorage.setItem("style", newStyle);
    document.documentElement.setAttribute("data-style", newStyle);
  };

  const changeColor = (newColor: string) => {
    setColor(newColor);
    localStorage.setItem("color", newColor);
    document.documentElement.setAttribute("data-color", newColor);
  };

  const handleClearProgress = async () => {
    if (window.confirm("PERINGATAN: Apakah Anda yakin ingin mereset SEMUA progress belajar flashcard? Anda akan mengulang semua kartu dari awal.\n\n(Catatan: Riwayat Kotoba TIDAK akan terhapus dan tetap tersimpan)")) {
      try {
        await db.progress.clear();
        alert("Semua progress hafalan berhasil di-reset! Riwayat kotoba tetap tersimpan.");
      } catch (error) {
        console.error(error);
        alert("Gagal mereset progress.");
      }
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4">
      <div className="mb-8">
        <h1 className="text-3xl font-extrabold mb-2">Pengaturan</h1>
        <p className="text-[var(--color-text-muted)]">Sesuaikan tampilan MyKaado sesuai selera Anda.</p>
      </div>

      <div className="space-y-10">
        {/* Color Mode */}
        <section className="pb-8 border-b-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
          <h2 className="text-sm font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-4">Mode Warna</h2>
          <div className="flex gap-3">
            <Button 
              variant={theme === "light" ? "primary" : "default"} 
              className="flex-1 max-w-[200px]"
              onClick={() => changeTheme("light")}
            >
              Terang (Light)
            </Button>
            <Button 
              variant={theme === "dark" ? "primary" : "default"} 
              className="flex-1 max-w-[200px]"
              onClick={() => changeTheme("dark")}
            >
              Gelap (Dark)
            </Button>
          </div>
        </section>

        {/* UI Style */}
        <section className="pb-8 border-b-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
          <h2 className="text-sm font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-4">Gaya Desain</h2>
          <div className="flex flex-col sm:flex-row gap-3">
            <Button 
              variant={style === "neobrutalism" ? "primary" : "default"} 
              className="flex-1 max-w-[200px]"
              onClick={() => changeStyle("neobrutalism")}
            >
              Neobrutalism
            </Button>
            <Button 
              variant={style === "modern" ? "primary" : "default"} 
              className="flex-1 max-w-[200px]"
              onClick={() => changeStyle("modern")}
            >
              Modern Sleek
            </Button>
          </div>
        </section>

        {/* Accent Color */}
        <section className="pb-8 border-b-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
          <h2 className="text-sm font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-4">Warna Aksen</h2>
          <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-3">
            {COLORS.map(c => (
              <button
                key={c.id}
                onClick={() => changeColor(c.id)}
                className={`flex flex-col items-center gap-2 p-2 rounded-lg transition-transform hover:scale-105 ${color === c.id ? 'bg-[var(--color-bg-nav)] border-[var(--bw-sm)] border-solid border-[var(--color-border-main)]' : 'border border-transparent'}`}
              >
                <div className="w-8 h-8 rounded-full border-[var(--bw-sm)] border-solid border-[var(--color-border-main)]" style={{ backgroundColor: c.hex }} />
                <span className="text-[10px] font-bold uppercase">{c.label}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Text-to-Speech & Character Voice Settings */}
        <section className="pb-8 border-b-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-sm font-bold text-[var(--color-text-muted)] uppercase tracking-wider flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-[var(--color-accent)]" />
              Suara &amp; Karakter (Text-to-Speech)
            </h2>
            {speechAvailable && (
              offlineVoiceCount > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
                  <WifiOff className="w-3 h-3" />
                  Siap Offline ({offlineVoiceCount} Suara Lokal)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                  <Globe className="w-3 h-3" />
                  {jaVoices.length > 0 ? "Mode Online / Fallback OS" : "Suara OS Default"}
                </span>
              )
            )}
          </div>
          <p className="text-[var(--color-text-muted)] text-sm mb-4">
            Pilih karakter suara Jepang untuk Flashcard dan Ringkasan Bunpou. Mode <strong>Neural AI</strong> menghadirkan 6 pengisi suara ekspresif yang otomatis tersimpan di penyimpanan offline perangkat agar cepat tanpa delay di Web maupun PWA.
          </p>

          {/* Engine Mode Selector */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
            {(
              [
                {
                  id: "neural" as TTSEngineMode,
                  title: "Neural AI Karakter (Rekomendasi)",
                  desc: "Suara manusia & anime Jepang asli · Auto-cache offline di IndexedDB",
                  icon: Sparkles,
                },
                {
                  id: "offline" as TTSEngineMode,
                  title: "Mesin Perangkat Lokal (0 KB)",
                  desc: "100% langsung dari suara bawaan Windows/HP · Bebas internet sejak awal",
                  icon: Zap,
                },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = ttsConfig.engine === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => updateTTS({ engine: opt.id })}
                  className={`p-3.5 text-left rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] transition-all flex items-start gap-3 ${
                    active
                      ? "bg-[var(--color-accent)] text-[var(--color-btn-text)] shadow-[3px_3px_0px_var(--color-shadow-main)]"
                      : "bg-[var(--color-bg-card)] text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)]"
                  }`}
                >
                  <Icon className="w-4 h-4 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold">{opt.title}</div>
                    <div className={`text-[11px] mt-0.5 ${active ? "opacity-90" : "text-[var(--color-text-muted)]"}`}>
                      {opt.desc}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* 6 Curated Characters Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
            {TTS_CHARACTERS.map((char) => {
              const isSelected = ttsConfig.characterId === char.id;
              const isPlaying = playingCharId === char.id;
              return (
                <Card
                  key={char.id}
                  onClick={() => updateTTS({ characterId: char.id })}
                  className={`p-4 cursor-pointer transition-all flex flex-col justify-between gap-3 ${
                    isSelected
                      ? "ring-2 ring-[var(--color-accent)] bg-[var(--color-bg-nav)]/60"
                      : "hover:-translate-y-0.5"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-10 h-10 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] flex items-center justify-center font-extrabold text-xs shrink-0 ${
                            isSelected
                              ? "bg-[var(--color-accent)] text-[var(--color-btn-text)]"
                              : "bg-[var(--color-bg-nav)] text-[var(--color-text-main)]"
                          }`}
                        >
                          {char.gender === "female" ? "女" : "男"}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-extrabold text-sm text-[var(--color-text-main)] truncate">
                              {char.name}
                            </span>
                            {isSelected && (
                              <Check className="w-4 h-4 text-[var(--color-accent)] stroke-[3] shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] font-bold text-[var(--color-text-muted)]">
                            {char.jpName} · {char.role}
                          </div>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[var(--color-bg-main)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] text-[var(--color-text-main)] shrink-0">
                        {char.badge}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--color-text-muted)] leading-relaxed">
                      {char.description}
                    </p>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-dashed border-[var(--color-border-main)]/30">
                    <span className="text-[10px] font-mono text-[var(--color-text-muted)]">
                      Nada {char.pitch.toFixed(2)} · Tempo {char.baseRate.toFixed(2)}x
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleTestCharacter(char.id, char.sampleText);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] text-xs font-bold transition-colors ${
                        isPlaying
                          ? "bg-[var(--color-accent)] text-[var(--color-btn-text)]"
                          : "bg-[var(--color-bg-card)] hover:bg-[var(--color-bg-nav)] text-[var(--color-text-main)]"
                      }`}
                    >
                      <Play className="w-3 h-3 fill-current" />
                      {isPlaying ? "Memutar..." : "Tes Suara"}
                    </button>
                  </div>
                </Card>
              );
            })}
          </div>

          {/* Speed & OS Voice Engine Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-5">
            <div>
              <label className="block text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">
                Kecepatan Bicara Global ({ttsConfig.rateMultiplier.toFixed(2)}x)
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "0.75x", val: 0.75 },
                  { label: "0.85x", val: 0.85 },
                  { label: "1.0x Normal", val: 1.0 },
                  { label: "1.15x", val: 1.15 },
                  { label: "1.25x", val: 1.25 },
                ].map((opt) => (
                  <Button
                    key={opt.val}
                    type="button"
                    size="sm"
                    variant={Math.abs(ttsConfig.rateMultiplier - opt.val) < 0.01 ? "primary" : "default"}
                    onClick={() => updateTTS({ rateMultiplier: opt.val })}
                    className="text-xs font-bold px-2.5"
                  >
                    {opt.label}
                  </Button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[var(--color-text-muted)] uppercase tracking-wider mb-2">
                Mesin Suara Perangkat (OS Voice)
              </label>
              <select
                value={ttsConfig.preferredVoiceURI}
                onChange={(e) => updateTTS({ preferredVoiceURI: e.target.value })}
                className="w-full px-3 py-2 text-xs font-bold rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
              >
                <option value="auto">Otomatis Sesuai Karakter (Prioritas Offline)</option>
                {jaVoices.map((v) => (
                  <option key={v.voiceURI} value={v.voiceURI}>
                    {v.name} ({v.localService ? "Offline" : "Online"} · {v.lang})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Custom Phrase Test */}
          <div className="flex flex-col sm:flex-row gap-2 mb-4">
            <input
              type="text"
              value={customTestText}
              onChange={(e) => setCustomTestText(e.target.value)}
              placeholder="Ketik kata atau kalimat Jepang untuk tes..."
              className="flex-1 px-3 py-2 text-sm jp-text rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-[var(--color-text-main)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
            <Button
              type="button"
              variant="primary"
              onClick={() => handleTestCharacter(ttsConfig.characterId, customTestText)}
              className="font-bold flex items-center justify-center gap-2 shrink-0"
            >
              <Sparkles className="w-4 h-4" />
              Putar Uji Coba
            </Button>
          </div>

          {/* Offline Audio Cache Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 mb-4 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)]">
            <div className="flex items-center gap-2 text-xs">
              <Database className="w-4 h-4 text-[var(--color-accent)] shrink-0" />
              <span className="font-bold">
                Cache Audio Offline: {cacheStats.count} rekaman
              </span>
              <span className="text-[var(--color-text-muted)]">
                ({(cacheStats.totalBytes / (1024 * 1024)).toFixed(2)} MB)
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={isCachingSamples}
                onClick={handlePrecacheSamples}
                className="text-xs font-bold h-8 px-2.5"
              >
                {isCachingSamples ? "Menyimpan..." : "Simpan 6 Sampel Offline"}
              </Button>
              {cacheStats.count > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="default"
                  onClick={handleClearAudioCache}
                  className="text-xs font-bold h-8 px-2.5 text-red-500 hover:text-red-600"
                  title="Hapus semua audio tersimpan di IndexedDB"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </Button>
              )}
            </div>
          </div>

          {/* Expandable Offline Guide */}
          <div className="rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-nav)]/40 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowOfflineGuide((prev) => !prev)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-bold text-[var(--color-text-main)] hover:bg-[var(--color-bg-nav)]/70 transition-colors"
            >
              <span className="flex items-center gap-2">
                <WifiOff className="w-3.5 h-3.5 text-[var(--color-accent)]" />
                Tips Agar Suara Tetap Berfungsi 100% Tanpa Internet (Web &amp; PWA)
              </span>
              <ChevronDown className={`w-4 h-4 transition-transform ${showOfflineGuide ? "rotate-180" : ""}`} />
            </button>
            {showOfflineGuide && (
              <div className="px-3.5 pb-3.5 pt-1 text-xs text-[var(--color-text-muted)] space-y-1.5 border-t border-[var(--color-border-main)]/20">
                <p>
                  <strong>• Windows 10/11:</strong> Buka <em>Settings → Time &amp; Language → Speech → Manage voices → Add voices</em> lalu unduh paket <strong>Japanese (Microsoft Haruka / Ayumi / Ichiro)</strong>. Setelah terunduh, suara langsung muncul sebagai <strong>Offline</strong> di PWA maupun browser.
                </p>
                <p>
                  <strong>• Android:</strong> Buka <em>Setelan → Sistem → Bahasa &amp; Masukan → Output Text-to-Speech → Ikon Gerigi Google → Pasang Data Suara → Jepang</em> agar paket suara offline tersimpan di HP.
                </p>
                <p>
                  <strong>• iPhone / iPad / Mac:</strong> Buka <em>Settings → Accessibility → Spoken Content → Voices → Japanese</em> (suara Kyoko / Otoya otomatis tersimpan lokal).
                </p>
              </div>
            )}
          </div>
        </section>

        {/* Offline Content Sync Engine (Dexie + Supabase) */}
        <section className="pb-8 border-b-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Database className="w-5 h-5 text-[var(--color-accent)]" />
              Database Offline &amp; Sinkronisasi (Dexie)
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[var(--color-bg-nav)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)]">
              {syncStatus.state === "syncing" || syncStatus.state === "checking"
                ? "Menyinkronkan..."
                : syncStatus.state === "offline"
                ? "Offline"
                : "Siap Offline"}
            </span>
          </div>
          <p className="text-xs text-[var(--color-text-muted)] mb-4">
            Seluruh Kotoba, Kanji, dan Bunpou disimpan di IndexedDB lokal agar buka menu &amp; flashcard instan tanpa menunggu jaringan. Perubahan dari Supabase otomatis dicek; jika ada update, tabel lama dibersihkan lalu diganti data baru.
          </p>

          <div className="grid grid-cols-3 gap-2.5 mb-4">
            <div className="p-3 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-center">
              <div className="text-lg font-extrabold">{syncStatus.counts.kotoba.toLocaleString("id-ID")}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Kotoba</div>
            </div>
            <div className="p-3 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-center">
              <div className="text-lg font-extrabold">{syncStatus.counts.kanji.toLocaleString("id-ID")}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Kanji</div>
            </div>
            <div className="p-3 rounded-[var(--radius-sm)] border-[length:var(--bw-sm)] border-solid border-[var(--color-border-main)] bg-[var(--color-bg-card)] text-center">
              <div className="text-lg font-extrabold">{syncStatus.counts.bunpou.toLocaleString("id-ID")}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-text-muted)]">Bunpou</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--color-text-muted)]">
              {syncStatus.message || (syncStatus.lastSyncedAt ? `Terakhir sync: ${new Date(syncStatus.lastSyncedAt).toLocaleString("id-ID")}` : "Belum pernah sinkronisasi")}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={syncStatus.state === "syncing" || syncStatus.state === "checking"}
                onClick={() => void syncManager.checkRemoteChanges(false)}
                className="text-xs font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncStatus.state === "checking" ? "animate-spin" : ""}`} />
                Cek Update
              </Button>
              <Button
                type="button"
                size="sm"
                variant="primary"
                disabled={syncStatus.state === "syncing" || syncStatus.state === "checking"}
                onClick={() => void syncManager.forceFullResync()}
                className="text-xs font-bold"
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${syncStatus.state === "syncing" ? "animate-spin" : ""}`} />
                Bersihkan &amp; Tarik Ulang
              </Button>
            </div>
          </div>
        </section>

        {/* Danger Zone */}
        <section>
          <h2 className="text-sm font-bold text-red-500 uppercase tracking-wider mb-2">Zona Bahaya</h2>
          <p className="text-[var(--color-text-muted)] mb-4 text-sm max-w-xl">
            Mereset data akan mengembalikan jadwal pengulangan flashcard (SRS) ke awal. Riwayat Kotoba yang pernah kamu latih tetap aman dan hanya bisa dihapus manual dari halaman Riwayat Kotoba.
          </p>
          <Button variant="danger" className="w-full sm:w-auto bg-red-500 text-white hover:bg-red-600 border-red-700 font-bold px-6" onClick={handleClearProgress}>
            Reset Semua Progress Flashcard
          </Button>
        </section>
      </div>
    </div>
  );
}
