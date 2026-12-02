export interface TTSCharacter {
  id: string;
  name: string;
  jpName: string;
  role: string;
  badge: string;
  description: string;
  gender: "female" | "male";
  pitch: number;
  baseRate: number;
  preferredVoiceHints: string[];
  sampleText: string;
}

export interface TTSConfig {
  characterId: string;
  preferredVoiceURI: string; // "auto" or specific voice.voiceURI / voice.name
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

export const TTS_CHARACTERS: TTSCharacter[] = [
  {
    id: "sakura",
    name: "Sakura Sensei",
    jpName: "さくら先生",
    role: "Guru Bahasa Jepang",
    badge: "Standar / N5-N4",
    description: "Artikulasi ramah dan jernih dengan tempo nyaman. Ideal untuk menghafal kotoba harian dan Irodori.",
    gender: "female",
    pitch: 1.08,
    baseRate: 0.88,
    preferredVoiceHints: ["nanami", "haruka", "kyoko", "ayumi", "google 日本語", "japanese", "o-ren", "mizuki"],
    sampleText: "こんにちは。今日も一緒に日本語を勉強しましょう。",
  },
  {
    id: "kenji",
    name: "Kenji Senpai",
    jpName: "健二先輩",
    role: "Rekan Kerja SSW",
    badge: "Suara Pria / SSW",
    description: "Nada suara pria yang mantap dan tegas. Sangat cocok untuk latihan pendengaran kerja lapangan & SSW.",
    gender: "male",
    pitch: 0.76,
    baseRate: 0.92,
    preferredVoiceHints: ["keita", "ichiro", "otoya", "hattori", "takumi", "male"],
    sampleText: "お疲れ様です。作業を始める前に安全確認をお願いします。",
  },
  {
    id: "yuki",
    name: "Yuki Chan",
    jpName: "ゆきちゃん",
    role: "Penutur Muda Kasual",
    badge: "Kasual / Ekspresif",
    description: "Nada cerah dan ekspresif seperti percakapan anak muda di Jepang maupun dialog keseharian.",
    gender: "female",
    pitch: 1.24,
    baseRate: 0.98,
    preferredVoiceHints: ["sayaka", "ayumi", "o-ren", "nanami", "haruka", "kyoko"],
    sampleText: "わあ、すごいですね！それ、すごく面白いと思います！",
  },
  {
    id: "tanaka",
    name: "Tanaka Kacho",
    jpName: "田中課長",
    role: "Profesional & Berita",
    badge: "Native Cepat / Bisnis",
    description: "Tempo cepat alami dan berwibawa seperti penyiar berita NHK atau rapat kantor tingkat N3 ke atas.",
    gender: "male",
    pitch: 0.84,
    baseRate: 1.08,
    preferredVoiceHints: ["keita", "otoya", "ichiro", "hattori", "nanami"],
    sampleText: "本日の会議を始めます。資料の三ページをご覧ください。",
  },
  {
    id: "yume",
    name: "Yume Tutor",
    jpName: "ゆめ",
    role: "Pelafalan Lambat",
    badge: "Lambat / Shadowing",
    description: "Tempo ekstra pelan agar mudah mendengar partikel, vokal panjang, serta konsonan ganda (っ).",
    gender: "female",
    pitch: 1.0,
    baseRate: 0.72,
    preferredVoiceHints: ["haruka", "kyoko", "nanami", "ayumi", "google 日本語"],
    sampleText: "ゆっくり聞いて、あとについて発音してみてください。",
  },
];

export const DEFAULT_TTS_CONFIG: TTSConfig = {
  characterId: "sakura",
  preferredVoiceURI: "auto",
  rateMultiplier: 1.0,
};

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
    return {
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

/**
 * Mengambil daftar suara bahasa Jepang yang tersedia di perangkat/browser.
 * Suara offline (localService === true) diprioritaskan di urutan atas.
 */
export function getAvailableJapaneseVoices(): JapaneseVoiceInfo[] {
  if (!isSpeechSupported()) return [];
  const voices = window.speechSynthesis.getVoices() || [];
  const jaVoices = voices.filter((v) => v.lang && v.lang.toLowerCase().startsWith("ja"));

  // Urutkan offline-ready (localService: true) terlebih dahulu, lalu urut alfabet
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

/**
 * Mendengarkan event saat browser selesai memuat daftar voice OS (penting untuk Chrome/Edge/Android).
 */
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

function findBestVoiceForCharacter(
  character: TTSCharacter,
  preferredVoiceURI: string,
  voices: JapaneseVoiceInfo[],
  requireOffline: boolean
): JapaneseVoiceInfo | null {
  if (voices.length === 0) return null;

  const offlineVoices = voices.filter((v) => v.localService);
  const candidatePool = requireOffline && offlineVoices.length > 0 ? offlineVoices : voices;

  // 1. Jika user memilih mesin suara spesifik dan kompatibel
  if (preferredVoiceURI && preferredVoiceURI !== "auto") {
    const exact = candidatePool.find(
      (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
    );
    if (exact) return exact;
    // Saat offline namun user sebelumnya memilih suara online, fallback ke pool offline
    if (!requireOffline) {
      const anyExact = voices.find(
        (v) => v.voiceURI === preferredVoiceURI || v.name === preferredVoiceURI
      );
      if (anyExact) return anyExact;
    }
  }

  // 2. Prioritaskan suara lokal (offline) saat mencari kecocokan karakter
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

export interface SpeakOptions {
  characterId?: string;
  preferredVoiceURI?: string;
  rateMultiplier?: number;
  ignoreMute?: boolean;
  onEnd?: () => void;
  onError?: () => void;
}

/**
 * Memutar pelafalan teks bahasa Jepang menggunakan profil karakter & suara offline-safe.
 */
export function speakJapanese(text: string, options: SpeakOptions = {}): void {
  if (!text || !isSpeechSupported()) return;

  if (!options.ignoreMute && localStorage.getItem(MUTE_STORAGE_KEY) === "true") {
    return;
  }

  const cleanText = text.replace(/[〜~]/g, "").trim();
  if (!cleanText) return;

  const config = loadTTSConfig();
  const character = getTTSCharacter(options.characterId ?? config.characterId);
  const preferredURI = options.preferredVoiceURI ?? config.preferredVoiceURI;
  const multiplier = options.rateMultiplier ?? config.rateMultiplier;
  const finalRate = Number(Math.min(1.8, Math.max(0.5, character.baseRate * multiplier)).toFixed(2));

  const voices = getAvailableJapaneseVoices();
  const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
  const selectedVoice = findBestVoiceForCharacter(character, preferredURI, voices, isOffline);

  const synth = window.speechSynthesis;
  synth.cancel();

  const createUtterance = (voiceInfo: JapaneseVoiceInfo | null, retried = false) => {
    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = voiceInfo?.lang || "ja-JP";
    utterance.pitch = character.pitch;
    utterance.rate = finalRate;
    if (voiceInfo?.voice) {
      utterance.voice = voiceInfo.voice;
    }

    if (options.onEnd) {
      utterance.onend = () => options.onEnd?.();
    }

    utterance.onerror = () => {
      // Jika suara online gagal (mis. koneksi terputus), coba fallback otomatis ke suara lokal offline / default OS
      if (!retried) {
        const offlineFallback = voices.find((v) => v.localService && v.voiceURI !== voiceInfo?.voiceURI) || null;
        if (voiceInfo !== null) {
          createUtterance(offlineFallback, true);
          return;
        }
      }
      options.onError?.();
    };

    synth.speak(utterance);
  };

  createUtterance(selectedVoice);
}

export function stopSpeaking(): void {
  if (!isSpeechSupported()) return;
  window.speechSynthesis.cancel();
}
