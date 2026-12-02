import { db } from "./db";

export interface TTSCharacter {
  id: string;
  name: string;
  jpName: string;
  role: string;
  badge: string;
  description: string;
  gender: "female" | "male";
  // Web Speech API (OS fallback / offline engine)
  pitch: number;
  baseRate: number;
  preferredVoiceHints: string[];
  // Neural AI Engine (Microsoft Neural Japanese Voices via /api/tts)
  neuralVoice: "ja-JP-NanamiNeural" | "ja-JP-KeitaNeural";
  neuralPitch: string;
  sampleText: string;
}

export type TTSEngineMode = "neural" | "offline";

export interface TTSConfig {
  engine: TTSEngineMode;
  characterId: string;
  preferredVoiceURI: string; // "auto" or specific OS voiceURI/name
  rateMultiplier: number;    // 0.75 to 1.25, default 1.0
}

export interface JapaneseVoiceInfo {
  name: string;
  voiceURI: string;
  lang: string;
  localService: boolean;
  voice: SpeechSynthesisVoice;
}

const STORAGE_KEY = "mykaado_tts_config";
const MUTE_STORAGE_KEY = "mykaado_flashcard_muted";
const MAX_RAM_BLOB_URLS = 250;
const MAX_IDB_CACHE_ENTRIES = 1500;

export const TTS_CHARACTERS: TTSCharacter[] = [
  {
    id: "sakura",
    name: "Sakura Sensei",
    jpName: "さくら先生",
    role: "Guru Wanita Ramah",
    badge: "Standar / N5-N4",
    description: "Suara wanita dewasa jernih dan hangat seperti pengajar profesional. Cocok untuk kosakata harian.",
    gender: "female",
    pitch: 1.06,
    baseRate: 0.90,
    preferredVoiceHints: ["nanami", "haruka", "kyoko", "ayumi", "google 日本語", "japanese", "o-ren"],
    neuralVoice: "ja-JP-NanamiNeural",
    neuralPitch: "+0%",
    sampleText: "こんにちは。今日も一緒に日本語を勉強しましょう。",
  },
  {
    id: "kenji",
    name: "Kenji Senpai",
    jpName: "健二先輩",
    role: "Rekan Kerja Pria / SSW",
    badge: "Suara Pria / SSW",
    description: "Suara pria dewasa yang natural, mantap, dan jelas. Ideal untuk simulasi kerja & kosakata SSW.",
    gender: "male",
    pitch: 0.78,
    baseRate: 0.94,
    preferredVoiceHints: ["keita", "ichiro", "otoya", "hattori", "takumi", "male"],
    neuralVoice: "ja-JP-KeitaNeural",
    neuralPitch: "-4%",
    sampleText: "お疲れ様です。作業を始める前に安全確認をお願いします。",
  },
  {
    id: "yuki",
    name: "Yuki Chan",
    jpName: "ゆきちゃん",
    role: "Gadis Ceria / Anime",
    badge: "Ekspresif / Kasual",
    description: "Nada tinggi ceria dan lincah ala karakter remaja Jepang & anime, membuat sesi belajar terasa hidup.",
    gender: "female",
    pitch: 1.25,
    baseRate: 1.02,
    preferredVoiceHints: ["sayaka", "ayumi", "o-ren", "nanami", "haruka", "kyoko"],
    neuralVoice: "ja-JP-NanamiNeural",
    neuralPitch: "+18%",
    sampleText: "わあ、すごいですね！それ、すごく面白いと思います！",
  },
  {
    id: "ren",
    name: "Ren Kohai",
    jpName: "レン",
    role: "Pemuda Energik",
    badge: "Pria Muda / Kasual",
    description: "Suara laki-laki muda yang ramah, ringan, dan bersemangat seperti teman sebaya di Jepang.",
    gender: "male",
    pitch: 1.02,
    baseRate: 1.00,
    preferredVoiceHints: ["keita", "otoya", "ichiro", "hattori"],
    neuralVoice: "ja-JP-KeitaNeural",
    neuralPitch: "+12%",
    sampleText: "ねえ、明日一緒に新しいレストランへ行ってみない？",
  },
  {
    id: "tanaka",
    name: "Tanaka Kacho",
    jpName: "田中課長",
    role: "Bariton / Penyiar Berita",
    badge: "Native Cepat / N3+",
    description: "Suara pria bariton tegas dengan tempo cepat alami ala berita NHK atau rapat bisnis perusahaan.",
    gender: "male",
    pitch: 0.72,
    baseRate: 1.06,
    preferredVoiceHints: ["keita", "ichiro", "otoya", "hattori"],
    neuralVoice: "ja-JP-KeitaNeural",
    neuralPitch: "-12%",
    sampleText: "本日の会議を始めます。資料の三ページをご覧ください。",
  },
  {
    id: "yume",
    name: "Yume Tutor",
    jpName: "ゆめ",
    role: "Pelafalan Lambat",
    badge: "Lambat / Shadowing",
    description: "Nada lembut dengan tempo ekstra pelan agar partikel, vokal panjang, dan huruf っ terdengar sangat jelas.",
    gender: "female",
    pitch: 1.12,
    baseRate: 0.74,
    preferredVoiceHints: ["haruka", "kyoko", "nanami", "ayumi", "google 日本語"],
    neuralVoice: "ja-JP-NanamiNeural",
    neuralPitch: "+6%",
    sampleText: "ゆっくり聞いて、あとについて発音してみてください。",
  },
];

export const DEFAULT_TTS_CONFIG: TTSConfig = {
  engine: "neural",
  characterId: "sakura",
  preferredVoiceURI: "auto",
  rateMultiplier: 1.0,
};

// Global state & caches to eliminate GC pauses, duplicate fetches, and stale playback
let currentPlaySeq = 0;
let activeAudioEl: HTMLAudioElement | null = null;
let activeUtteranceRef: SpeechSynthesisUtterance | null = null;
let speechWarmedUp = false;
let pendingSpeechTimer: ReturnType<typeof setTimeout> | null = null;

const ramBlobUrlCache = new Map<string, string>();
const inFlightAudioFetches = new Map<string, Promise<Blob | null>>();

export function loadTTSConfig(): TTSConfig {
  if (typeof window === "undefined") return DEFAULT_TTS_CONFIG;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_TTS_CONFIG;
    const parsed = JSON.parse(raw);
    const validChar = TTS_CHARACTERS.some((c) => c.id === parsed.characterId)
      ? parsed.characterId
      : DEFAULT_TTS_CONFIG.characterId;
    const rate = typeof parsed.rateMultiplier === "number"
      ? Math.min(1.4, Math.max(0.65, parsed.rateMultiplier))
      : 1.0;
    const engine: TTSEngineMode = parsed.engine === "offline" ? "offline" : "neural";
    return {
      engine,
      characterId: validChar,
      preferredVoiceURI: typeof parsed.preferredVoiceURI === "string" && parsed.preferredVoiceURI
        ? parsed.preferredVoiceURI
        : "auto",
      rateMultiplier: rate,
    };
  } catch {
    return DEFAULT_TTS_CONFIG;
  }
}

export function saveTTSConfig(config: TTSConfig): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
  } catch (e) {
    console.warn("Failed to save TTS config:", e);
  }
}

export function getTTSCharacter(characterId?: string): TTSCharacter {
  return TTS_CHARACTERS.find((c) => c.id === characterId) || TTS_CHARACTERS[0];
}

export function isSpeechSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

function buildAudioCacheKey(character: TTSCharacter, finalRate: number, cleanText: string): string {
  return `${character.neuralVoice}|${character.neuralPitch}|${finalRate.toFixed(2)}|${cleanText}`;
}

function rememberRamUrl(cacheKey: string, blob: Blob): string {
  const existing = ramBlobUrlCache.get(cacheKey);
  if (existing) {
    ramBlobUrlCache.delete(cacheKey);
    ramBlobUrlCache.set(cacheKey, existing);
    return existing;
  }

  const url = URL.createObjectURL(blob);
  if (ramBlobUrlCache.size >= MAX_RAM_BLOB_URLS) {
    const oldestKey = ramBlobUrlCache.keys().next().value;
    if (oldestKey) {
      const oldUrl = ramBlobUrlCache.get(oldestKey);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      ramBlobUrlCache.delete(oldestKey);
    }
  }
  ramBlobUrlCache.set(cacheKey, url);
  return url;
}

/**
 * Mengambil daftar suara bahasa Jepang yang tersedia di perangkat/browser.
 * Suara offline (localService === true) diprioritaskan di urutan atas.
 */
export function getAvailableJapaneseVoices(): JapaneseVoiceInfo[] {
  if (!isSpeechSupported()) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const jaVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("ja"));

  return jaVoices
    .map((v) => ({
      name: v.name,
      voiceURI: v.voiceURI || v.name,
      lang: v.lang,
      localService: Boolean(v.localService),
      voice: v,
    }))
    .sort((a, b) => {
      if (a.localService !== b.localService) {
        return a.localService ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
}

export function subscribeVoicesChanged(callback: () => void): () => void {
  if (!isSpeechSupported()) return () => {};
  const synth = window.speechSynthesis;
  const handler = () => callback();
  if (typeof synth.addEventListener === "function") {
    synth.addEventListener("voiceschanged", handler);
    return () => synth.removeEventListener("voiceschanged", handler);
  }
  const prev = synth.onvoiceschanged;
  synth.onvoiceschanged = handler;
  return () => {
    if (synth.onvoiceschanged === handler) {
      synth.onvoiceschanged = prev || null;
    }
  };
}

function findBestLocalVoice(
  character: TTSCharacter,
  preferredVoiceURI: string,
  voices: JapaneseVoiceInfo[],
  requireOffline: boolean
): JapaneseVoiceInfo | null {
  if (voices.length === 0) return null;

  const offlineVoices = voices.filter((v) => v.localService);
  const candidatePool = requireOffline && offlineVoices.length > 0 ? offlineVoices : voices;

  if (preferredVoiceURI && preferredVoiceURI !== "auto") {
    const exact = candidatePool.find(
      (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
    );
    if (exact) return exact;
    if (!requireOffline) {
      const anyExact = voices.find(
        (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
      );
      if (anyExact) return anyExact;
    }
  }

  // Always prefer zero-latency localService voices first so Chromium doesn't stall on Google network voice
  const searchOrder = offlineVoices.length > 0 ? [offlineVoices, candidatePool] : [candidatePool];
  for (const pool of searchOrder) {
    for (const hint of character.preferredVoiceHints) {
      const matched = pool.find((v) => v.name.toLowerCase().includes(hint.toLowerCase()));
      if (matched) return matched;
    }
    if (pool.length > 0) return pool[0];
  }

  return candidatePool[0] || null;
}

/**
 * Bangunkan mesin SpeechSynthesis OS satu kali agar tidak mengalami cold-start lag saat kartu pertama dibuka.
 */
export function warmupSpeechEngine(): void {
  if (speechWarmedUp || !isSpeechSupported()) return;
  speechWarmedUp = true;
  try {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) return;
    const warm = new SpeechSynthesisUtterance(" ");
    warm.volume = 0;
    warm.lang = "ja-JP";
    const voices = getAvailableJapaneseVoices();
    const local = voices.find((v) => v.localService);
    if (local) warm.voice = local.voice;
    synth.speak(warm);
  } catch {
    // Ignore warmup failures
  }
}

/**
 * Pemutaran instan via Web Speech API lokal dengan perbaikan bug delay/queue-sticking Chrome Windows.
 */
function speakViaLocalOS(
  cleanText: string,
  character: TTSCharacter,
  preferredVoiceURI: string,
  finalRate: number,
  playSeq: number,
  onEnd?: () => void,
  onError?: () => void
): void {
  if (!isSpeechSupported()) {
    onError?.();
    return;
  }

  const synth = window.speechSynthesis;
  const voices = getAvailableJapaneseVoices();
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  const selectedVoice = findBestLocalVoice(character, preferredVoiceURI, voices, isOffline);

  const runSpeak = () => {
    if (playSeq !== currentPlaySeq) return;

    const utterance = new SpeechSynthesisUtterance(cleanText);
    activeUtteranceRef = utterance; // Prevent V8 GC freeze in Chrome
    utterance.lang = selectedVoice?.lang || "ja-JP";
    utterance.pitch = character.pitch;
    utterance.rate = finalRate;
    if (selectedVoice?.voice) {
      utterance.voice = selectedVoice.voice;
    }

    utterance.onend = () => {
      if (activeUtteranceRef === utterance) activeUtteranceRef = null;
      if (playSeq === currentPlaySeq) onEnd?.();
    };

    utterance.onerror = () => {
      if (activeUtteranceRef === utterance) activeUtteranceRef = null;
      if (playSeq === currentPlaySeq) onError?.();
    };

    if (synth.paused) synth.resume();
    synth.speak(utterance);
  };

  if (pendingSpeechTimer) {
    clearTimeout(pendingSpeechTimer);
    pendingSpeechTimer = null;
  }

  // Kritis: Jangan panggil cancel() jika queue kosong karena memicu SAPI COM reset delay di Chrome Windows!
  if (synth.speaking || synth.pending) {
    synth.cancel();
    synth.resume();
    pendingSpeechTimer = setTimeout(() => {
      pendingSpeechTimer = null;
      runSpeak();
    }, 25);
  } else {
    runSpeak();
  }
}

async function fetchAndCacheNeuralBlob(
  cleanText: string,
  character: TTSCharacter,
  finalRate: number
): Promise<Blob | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return null;
  }

  const cacheKey = buildAudioCacheKey(character, finalRate, cleanText);

  const existingPromise = inFlightAudioFetches.get(cacheKey);
  if (existingPromise) return existingPromise;

  const task = (async () => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2800);

    try {
      const params = new URLSearchParams({
        text: cleanText,
        voice: character.neuralVoice,
        pitch: character.neuralPitch,
        rate: finalRate.toFixed(2),
      });

      const res = await fetch(`/api/tts?${params.toString()}`, {
        signal: controller.signal,
      });

      if (!res.ok) return null;
      const contentType = res.headers.get("content-type") || "";
      if (!contentType.includes("audio")) return null;

      const blob = await res.blob();
      if (!blob || blob.size === 0) return null;

      // Simpan ke RAM & IndexedDB agar berikutnya 0ms & 100% offline
      rememberRamUrl(cacheKey, blob);
      try {
        await db.audio_cache.put({
          key: cacheKey,
          blob,
          created_at: Date.now(),
        });
        // Pangkas cache terlama secara berkala jika melebihi batas aman
        const total = await db.audio_cache.count();
        if (total > MAX_IDB_CACHE_ENTRIES) {
          const oldest = await db.audio_cache.orderBy("created_at").limit(total - MAX_IDB_CACHE_ENTRIES).primaryKeys();
          if (oldest.length > 0) await db.audio_cache.bulkDelete(oldest as string[]);
        }
      } catch {
        // Ignore IndexedDB quota errors gracefully
      }

      return blob;
    } catch {
      return null;
    } finally {
      clearTimeout(timeoutId);
      inFlightAudioFetches.delete(cacheKey);
    }
  })();

  inFlightAudioFetches.set(cacheKey, task);
  return task;
}

function playBlobUrl(
  url: string,
  playSeq: number,
  onEnd?: () => void,
  onError?: () => void
): void {
  if (playSeq !== currentPlaySeq) return;

  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
    activeAudioEl = null;
  }

  const audio = new Audio(url);
  activeAudioEl = audio;

  audio.onended = () => {
    if (activeAudioEl === audio) activeAudioEl = null;
    if (playSeq === currentPlaySeq) onEnd?.();
  };

  audio.onerror = () => {
    if (activeAudioEl === audio) activeAudioEl = null;
    if (playSeq === currentPlaySeq) onError?.();
  };

  audio.play().catch(() => {
    if (activeAudioEl === audio) activeAudioEl = null;
    if (playSeq === currentPlaySeq) onError?.();
  });
}

export interface SpeakOptions {
  engine?: TTSEngineMode;
  characterId?: string;
  preferredVoiceURI?: string;
  rateMultiplier?: number;
  ignoreMute?: boolean;
  onEnd?: () => void;
  onError?: () => void;
}

/**
 * Memutar pelafalan teks bahasa Jepang:
 * 1. Cek RAM cache (<1ms) & IndexedDB cache (~2ms) -> Instan & 100% Offline PWA!
 * 2. Jika belum ter-cache & online & mode "neural": ambil Neural AI (/api/tts) + auto-simpan offline.
 * 3. Jika offline atau timeout: fallback instan ke Web Speech API lokal bebas delay.
 */
export function speakJapanese(text: string, options: SpeakOptions = {}): void {
  if (!text || typeof window === "undefined") return;

  if (!options.ignoreMute && localStorage.getItem(MUTE_STORAGE_KEY) === "true") {
    return;
  }

  const cleanText = text.replace(/[〜~]/g, "").trim();
  if (!cleanText) return;

  const config = loadTTSConfig();
  const engine = options.engine ?? config.engine;
  const character = getTTSCharacter(options.characterId ?? config.characterId);
  const preferredURI = options.preferredVoiceURI ?? config.preferredVoiceURI;
  const multiplier = options.rateMultiplier ?? config.rateMultiplier;
  const finalRate = Number(Math.min(1.8, Math.max(0.5, character.baseRate * multiplier)).toFixed(2));

  // Hentikan audio sebelumnya dengan bersih
  stopSpeaking();
  const playSeq = ++currentPlaySeq;

  if (engine === "offline") {
    speakViaLocalOS(cleanText, character, preferredURI, finalRate, playSeq, options.onEnd, options.onError);
    return;
  }

  const cacheKey = buildAudioCacheKey(character, finalRate, cleanText);

  // Fast path 1: RAM cache (<1ms synchronous!)
  const ramUrl = ramBlobUrlCache.get(cacheKey);
  if (ramUrl) {
    playBlobUrl(ramUrl, playSeq, options.onEnd, () => {
      speakViaLocalOS(cleanText, character, preferredURI, finalRate, playSeq, options.onEnd, options.onError);
    });
    return;
  }

  // Fast path 2: IndexedDB offline cache (~2ms) -> else Network Neural -> else Local OS fallback
  void (async () => {
    try {
      const idbItem = await db.audio_cache.get(cacheKey);
      if (playSeq !== currentPlaySeq) return;

      if (idbItem && idbItem.blob && idbItem.blob.size > 0) {
        const url = rememberRamUrl(cacheKey, idbItem.blob);
        playBlobUrl(url, playSeq, options.onEnd, () => {
          speakViaLocalOS(cleanText, character, preferredURI, finalRate, playSeq, options.onEnd, options.onError);
        });
        return;
      }
    } catch {
      // Continue to network fetch if IDB read fails
    }

    const blob = await fetchAndCacheNeuralBlob(cleanText, character, finalRate);
    if (playSeq !== currentPlaySeq) return;

    if (blob) {
      const url = rememberRamUrl(cacheKey, blob);
      playBlobUrl(url, playSeq, options.onEnd, () => {
        speakViaLocalOS(cleanText, character, preferredURI, finalRate, playSeq, options.onEnd, options.onError);
      });
    } else {
      speakViaLocalOS(cleanText, character, preferredURI, finalRate, playSeq, options.onEnd, options.onError);
    }
  })();
}

/**
 * Prefetch diam-diam di background untuk kartu flashcard berikutnya / contoh kalimat pengaturan
 * sehingga saat diputar terasa 0ms (tanpa delay sedikitpun) & otomatis tersimpan offline!
 */
export async function prefetchJapaneseAudio(
  texts: string[],
  options: Pick<SpeakOptions, "characterId" | "rateMultiplier" | "engine"> = {}
): Promise<void> {
  if (typeof window === "undefined") return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;

  const config = loadTTSConfig();
  const engine = options.engine ?? config.engine;
  if (engine === "offline") return;

  const character = getTTSCharacter(options.characterId ?? config.characterId);
  const multiplier = options.rateMultiplier ?? config.rateMultiplier;
  const finalRate = Number(Math.min(1.8, Math.max(0.5, character.baseRate * multiplier)).toFixed(2));

  for (const rawText of texts) {
    const cleanText = (rawText || "").replace(/[〜~]/g, "").trim();
    if (!cleanText) continue;

    const cacheKey = buildAudioCacheKey(character, finalRate, cleanText);
    if (ramBlobUrlCache.has(cacheKey)) continue;

    try {
      const idbItem = await db.audio_cache.get(cacheKey);
      if (idbItem && idbItem.blob && idbItem.blob.size > 0) {
        rememberRamUrl(cacheKey, idbItem.blob);
        continue;
      }
    } catch {
      // Ignore
    }

    await fetchAndCacheNeuralBlob(cleanText, character, finalRate);
  }
}

export async function getAudioCacheStats(): Promise<{ count: number; totalBytes: number }> {
  try {
    const items = await db.audio_cache.toArray();
    let totalBytes = 0;
    for (const item of items) {
      totalBytes += item.blob?.size || 0;
    }
    return { count: items.length, totalBytes };
  } catch {
    return { count: 0, totalBytes: 0 };
  }
}

export async function clearAudioCache(): Promise<void> {
  for (const url of ramBlobUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  ramBlobUrlCache.clear();
  try {
    await db.audio_cache.clear();
  } catch {
    // Ignore
  }
}

export function stopSpeaking(): void {
  currentPlaySeq++;
  if (pendingSpeechTimer) {
    clearTimeout(pendingSpeechTimer);
    pendingSpeechTimer = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore
    }
    activeAudioEl = null;
  }
  if (isSpeechSupported()) {
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
  }
}
