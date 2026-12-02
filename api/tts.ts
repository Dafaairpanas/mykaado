import type { IncomingMessage, ServerResponse } from "http";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";

const ALLOWED_VOICES = new Set([
  "ja-JP-NanamiNeural",
  "ja-JP-KeitaNeural",
]);

const PITCH_REGEX = /^[+-]?\d{1,2}%$/;

// In-memory LRU cache to serve repeated phrases / sample sentences in <2ms
const MEMORY_CACHE_LIMIT = 200;
const audioMemoryCache = new Map<string, Buffer>();

export interface EdgeTTSParams {
  text: string;
  voice?: string;
  pitch?: string;
  rate?: number;
}

export async function synthesizeEdgeTTSBuffer(params: EdgeTTSParams): Promise<Buffer> {
  const cleanText = (params.text || "").replace(/[〜~]/g, "").trim().slice(0, 400);
  if (!cleanText) {
    throw new Error("Empty text");
  }

  const voice = params.voice && ALLOWED_VOICES.has(params.voice)
    ? params.voice
    : "ja-JP-NanamiNeural";

  const pitch = params.pitch && PITCH_REGEX.test(params.pitch)
    ? params.pitch
    : "+0%";

  const rawRate = typeof params.rate === "number" && !Number.isNaN(params.rate) ? params.rate : 1.0;
  const rate = Number(Math.min(1.8, Math.max(0.5, rawRate)).toFixed(2));

  const cacheKey = `${voice}|${pitch}|${rate}|${cleanText}`;
  const cached = audioMemoryCache.get(cacheKey);
  if (cached) {
    // Refresh LRU order
    audioMemoryCache.delete(cacheKey);
    audioMemoryCache.set(cacheKey, cached);
    return cached;
  }

  const tts = new MsEdgeTTS({
    connectionTimeoutMs: 6000,
    synthesisTimeoutMs: 10000,
  });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleanText, { pitch, rate });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer) => chunks.push(chunk));
      audioStream.on("end", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const buffer = Buffer.concat(chunks);
    if (buffer.length === 0) {
      throw new Error("Synthesized empty audio buffer");
    }

    if (audioMemoryCache.size >= MEMORY_CACHE_LIMIT) {
      const oldestKey = audioMemoryCache.keys().next().value;
      if (oldestKey) audioMemoryCache.delete(oldestKey);
    }
    audioMemoryCache.set(cacheKey, buffer);

    return buffer;
  } finally {
    try {
      tts.close();
    } catch {
      // Ignore close cleanup errors
    }
  }
}

export async function handleTTSHttpRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method && req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  try {
    const rawUrl = req.url || "/";
    const parsedUrl = new URL(rawUrl, "http://localhost");
    const text = parsedUrl.searchParams.get("text") || "";
    const voice = parsedUrl.searchParams.get("voice") || "ja-JP-NanamiNeural";
    const pitch = parsedUrl.searchParams.get("pitch") || "+0%";
    const rate = parseFloat(parsedUrl.searchParams.get("rate") || "1.0");

    if (!text.trim()) {
      res.statusCode = 400;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "Missing text parameter" }));
      return;
    }

    const buffer = await synthesizeEdgeTTSBuffer({ text, voice, pitch, rate });

    res.statusCode = 200;
    res.setHeader("Content-Type", "audio/mpeg");
    res.setHeader("Content-Length", buffer.length.toString());
    res.setHeader(
      "Cache-Control",
      "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400"
    );
    res.end(buffer);
  } catch (err: any) {
    res.statusCode = 502;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        error: "TTS synthesis failed",
        details: err?.message || "Unknown error",
      })
    );
  }
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleTTSHttpRequest(req, res);
}
