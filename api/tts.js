var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
var ALLOWED_VOICES = new Set([
    "ja-JP-NanamiNeural",
    "ja-JP-KeitaNeural",
]);
var PITCH_REGEX = /^[+-]?\d{1,2}%$/;
// In-memory LRU cache to serve repeated phrases / sample sentences in <2ms
var MEMORY_CACHE_LIMIT = 200;
var audioMemoryCache = new Map();
export function synthesizeEdgeTTSBuffer(params) {
    return __awaiter(this, void 0, void 0, function () {
        var cleanText, voice, pitch, rawRate, rate, cacheKey, cached, tts, audioStream_1, chunks_1, buffer, oldestKey;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    cleanText = (params.text || "").replace(/[〜~]/g, "").trim().slice(0, 400);
                    if (!cleanText) {
                        throw new Error("Empty text");
                    }
                    voice = params.voice && ALLOWED_VOICES.has(params.voice)
                        ? params.voice
                        : "ja-JP-NanamiNeural";
                    pitch = params.pitch && PITCH_REGEX.test(params.pitch)
                        ? params.pitch
                        : "+0%";
                    rawRate = typeof params.rate === "number" && !Number.isNaN(params.rate) ? params.rate : 1.0;
                    rate = Number(Math.min(1.8, Math.max(0.5, rawRate)).toFixed(2));
                    cacheKey = "".concat(voice, "|").concat(pitch, "|").concat(rate, "|").concat(cleanText);
                    cached = audioMemoryCache.get(cacheKey);
                    if (cached) {
                        // Refresh LRU order
                        audioMemoryCache.delete(cacheKey);
                        audioMemoryCache.set(cacheKey, cached);
                        return [2 /*return*/, cached];
                    }
                    tts = new MsEdgeTTS({
                        connectionTimeoutMs: 6000,
                        synthesisTimeoutMs: 10000,
                    });
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, , 4, 5]);
                    return [4 /*yield*/, tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)];
                case 2:
                    _a.sent();
                    audioStream_1 = tts.toStream(cleanText, { pitch: pitch, rate: rate }).audioStream;
                    chunks_1 = [];
                    return [4 /*yield*/, new Promise(function (resolve, reject) {
                            audioStream_1.on("data", function (chunk) { return chunks_1.push(chunk); });
                            audioStream_1.on("end", function () { return resolve(); });
                            audioStream_1.on("error", function (err) { return reject(err); });
                        })];
                case 3:
                    _a.sent();
                    buffer = Buffer.concat(chunks_1);
                    if (buffer.length === 0) {
                        throw new Error("Synthesized empty audio buffer");
                    }
                    if (audioMemoryCache.size >= MEMORY_CACHE_LIMIT) {
                        oldestKey = audioMemoryCache.keys().next().value;
                        if (oldestKey)
                            audioMemoryCache.delete(oldestKey);
                    }
                    audioMemoryCache.set(cacheKey, buffer);
                    return [2 /*return*/, buffer];
                case 4:
                    try {
                        tts.close();
                    }
                    catch (_b) {
                        // Ignore close cleanup errors
                    }
                    return [7 /*endfinally*/];
                case 5: return [2 /*return*/];
            }
        });
    });
}
export function handleTTSHttpRequest(req, res) {
    return __awaiter(this, void 0, void 0, function () {
        var rawUrl, parsedUrl, text, voice, pitch, rate, buffer, err_1;
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0:
                    if (req.method && req.method !== "GET") {
                        res.statusCode = 405;
                        res.setHeader("Content-Type", "application/json");
                        res.end(JSON.stringify({ error: "Method not allowed" }));
                        return [2 /*return*/];
                    }
                    _a.label = 1;
                case 1:
                    _a.trys.push([1, 3, , 4]);
                    rawUrl = req.url || "/";
                    parsedUrl = new URL(rawUrl, "http://localhost");
                    text = parsedUrl.searchParams.get("text") || "";
                    voice = parsedUrl.searchParams.get("voice") || "ja-JP-NanamiNeural";
                    pitch = parsedUrl.searchParams.get("pitch") || "+0%";
                    rate = parseFloat(parsedUrl.searchParams.get("rate") || "1.0");
                    if (!text.trim()) {
                        res.statusCode = 400;
                        res.setHeader("Content-Type", "application/json");
                        res.end(JSON.stringify({ error: "Missing text parameter" }));
                        return [2 /*return*/];
                    }
                    return [4 /*yield*/, synthesizeEdgeTTSBuffer({ text: text, voice: voice, pitch: pitch, rate: rate })];
                case 2:
                    buffer = _a.sent();
                    res.statusCode = 200;
                    res.setHeader("Content-Type", "audio/mpeg");
                    res.setHeader("Content-Length", buffer.length.toString());
                    res.setHeader("Cache-Control", "public, max-age=604800, s-maxage=604800, stale-while-revalidate=86400");
                    res.end(buffer);
                    return [3 /*break*/, 4];
                case 3:
                    err_1 = _a.sent();
                    res.statusCode = 502;
                    res.setHeader("Content-Type", "application/json");
                    res.end(JSON.stringify({
                        error: "TTS synthesis failed",
                        details: (err_1 === null || err_1 === void 0 ? void 0 : err_1.message) || "Unknown error",
                    }));
                    return [3 /*break*/, 4];
                case 4: return [2 /*return*/];
            }
        });
    });
}
export default function handler(req, res) {
    return __awaiter(this, void 0, void 0, function () {
        return __generator(this, function (_a) {
            switch (_a.label) {
                case 0: return [4 /*yield*/, handleTTSHttpRequest(req, res)];
                case 1:
                    _a.sent();
                    return [2 /*return*/];
            }
        });
    });
}
