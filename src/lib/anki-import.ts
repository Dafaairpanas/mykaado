import { kanaToRomaji } from "./romaji";
import type { CustomCard, CustomDeck } from "@/types";

export interface ParsedCardItem {
  kanji: string;
  kana: string;
  romaji: string;
  meaning: string;
  notes?: string;
  subdeck?: string;
  rawLine?: string;
}

export interface ParseResult {
  cards: ParsedCardItem[];
  errors: { line: number; text: string; reason: string }[];
  totalLines: number;
}

/**
 * Parse text content into card items with optional subdeck support.
 * Supports delimiters: semicolon (;) [primary], tab (\t), comma (,)
 * Supports subdeck sections:
 *  - Heading: # Hari 1, ## Hari 2
 *  - Bracket: [Hari 1]
 *  - Banner: === Hari 1 ===
 *  - Inline prefix: Hari 1::kanji;kana;arti or [Hari 1];kanji;kana;arti
 * Expected format: kanji;kana;arti or kanji;kana;arti;romaji;notes
 */
export function parseImportText(text: string, options: { autoRomaji?: boolean } = { autoRomaji: true }): ParseResult {
  const lines = text.split(/\r?\n/);
  const cards: ParsedCardItem[] = [];
  const errors: { line: number; text: string; reason: string }[] = [];

  let currentSubdeck: string | undefined = undefined;

  lines.forEach((rawLine, idx) => {
    const lineNum = idx + 1;
    const trimmed = rawLine.trim();

    // Skip empty lines
    if (!trimmed) {
      return;
    }

    // 1. Detect section headers for subdeck grouping:
    // e.g. # Hari 1: Kebersihan, [Hari 1], === Hari 1 ===, @ Hari 1
    const headingMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
    const bracketMatch = trimmed.match(/^\[([^\];]+)\]$/);
    const bannerMatch = trimmed.match(/^[=\-]{2,}\s*(.+?)\s*[=\-]{2,}$/);
    const atMatch = trimmed.match(/^@(?:deck|subdeck)?\s*(.+)$/i);

    if (headingMatch || bracketMatch || bannerMatch || atMatch) {
      const detected = (headingMatch?.[1] || bracketMatch?.[1] || bannerMatch?.[1] || atMatch?.[1])?.trim();
      if (detected) {
        currentSubdeck = detected;
        return;
      }
    }

    // Skip standard comments that don't match subdeck heading
    if (trimmed.startsWith("//") || trimmed.startsWith("/*")) {
      return;
    }

    let lineToParse = trimmed;
    let cardSubdeck = currentSubdeck;

    // 2. Check for inline subdeck prefix:
    // e.g. Hari 1::kanji;kana;arti or [Hari 1];kanji;kana;arti
    if (lineToParse.includes("::")) {
      const parts = lineToParse.split("::");
      if (parts.length >= 2 && !parts[0].includes(";")) {
        cardSubdeck = parts[0].trim();
        lineToParse = parts.slice(1).join("::").trim();
      }
    } else if (lineToParse.startsWith("[") && lineToParse.includes("];")) {
      const closeBracketIdx = lineToParse.indexOf("];");
      cardSubdeck = lineToParse.slice(1, closeBracketIdx).trim();
      lineToParse = lineToParse.slice(closeBracketIdx + 2).trim();
    }

    // Detect delimiter: semicolon > tab > comma
    let parts: string[] = [];
    if (lineToParse.includes(";")) {
      parts = lineToParse.split(";").map(p => p.trim());
    } else if (lineToParse.includes("\t")) {
      parts = lineToParse.split("\t").map(p => p.trim());
    } else if (lineToParse.includes(",")) {
      parts = lineToParse.split(",").map(p => p.trim());
    } else {
      errors.push({
        line: lineNum,
        text: rawLine,
        reason: "Format tidak dikenali. Gunakan pemisah titik koma (;) contoh: kanji;kana;arti"
      });
      return;
    }

    // 3. Check if first column is explicit subdeck (e.g. Hari 1;kanji;kana;arti)
    const subdeckKeywords = /^(hari|bab|lesson|unit|sesi|ch|part|deck|subdeck)\s*\d+/i;
    if (parts.length >= 4 && (subdeckKeywords.test(parts[0]) || parts[0].startsWith("["))) {
      cardSubdeck = parts[0].replace(/^\[|\]$/g, "").trim();
      parts = parts.slice(1);
    } else if (parts.length >= 4 && (subdeckKeywords.test(parts[3]) || parts[3].startsWith("["))) {
      // Or 4th column is subdeck: kanji;kana;arti;Hari 1
      cardSubdeck = parts[3].replace(/^\[|\]$/g, "").trim();
      parts = [parts[0], parts[1], parts[2], ...parts.slice(4)];
    }

    if (parts.length >= 3) {
      const kanji = parts[0];
      let kana = parts[1];
      const meaning = parts[2];
      let romaji = parts[3] || "";
      const notes = parts.slice(4).join("; ") || undefined;

      if (!kana && kanji) kana = kanji;
      if (!romaji && options.autoRomaji && kana) {
        romaji = kanaToRomaji(kana);
      }

      cards.push({
        kanji,
        kana,
        romaji,
        meaning,
        notes,
        subdeck: cardSubdeck,
        rawLine
      });
    } else if (parts.length === 2) {
      // If only 2 parts: e.g. kanji/kana;arti
      const first = parts[0];
      const second = parts[1];
      const isKanaOnly = /^[\u3040-\u309F\u30A0-\u30FF\u30FC\s]+$/.test(first);
      const kanji = first;
      const kana = isKanaOnly ? first : first;
      const meaning = second;
      const romaji = options.autoRomaji ? kanaToRomaji(kana) : "";

      cards.push({
        kanji,
        kana,
        romaji,
        meaning,
        subdeck: cardSubdeck,
        rawLine
      });
    } else {
      errors.push({
        line: lineNum,
        text: rawLine,
        reason: "Kurang kolom data. Minimal harus ada kanji dan arti (contoh: kanji;kana;arti)"
      });
    }
  });

  return {
    cards,
    errors,
    totalLines: lines.length
  };
}

/**
 * Parse JSON text (either an array of card objects or an exported deck object)
 */
export function parseImportJson(jsonStr: string, options: { autoRomaji?: boolean } = { autoRomaji: true }): ParseResult {
  const cards: ParsedCardItem[] = [];
  const errors: { line: number; text: string; reason: string }[] = [];

  try {
    const parsed = JSON.parse(jsonStr);
    let rawList: any[] = [];

    if (Array.isArray(parsed)) {
      rawList = parsed;
    } else if (parsed && typeof parsed === "object") {
      if (Array.isArray(parsed.cards)) {
        rawList = parsed.cards;
      } else if (Array.isArray(parsed.items)) {
        rawList = parsed.items;
      } else if (Array.isArray(parsed.data)) {
        rawList = parsed.data;
      } else {
        throw new Error("Objek JSON tidak memiliki array kartu (cards/items/data)");
      }
    } else {
      throw new Error("Format JSON harus berupa array kartu atau objek dengan list kartu");
    }

    rawList.forEach((item, idx) => {
      const kanji = item.kanji || item.front || item.word || item.vocab || "";
      const kana = item.kana || item.reading || item.pronunciation || kanji;
      const meaning = item.meaning || item.back || item.arti || item.definition || "";
      let romaji = item.romaji || "";
      const notes = item.notes || item.catatan || item.example || "";

      if (!kanji && !kana) {
        errors.push({
          line: idx + 1,
          text: JSON.stringify(item),
          reason: "Kartu tidak memiliki kanji atau kana"
        });
        return;
      }

      if (!meaning) {
        errors.push({
          line: idx + 1,
          text: JSON.stringify(item),
          reason: "Kartu tidak memiliki arti/meaning"
        });
        return;
      }

      if (!romaji && options.autoRomaji && kana) {
        romaji = kanaToRomaji(kana);
      }

      cards.push({
        kanji: kanji || kana,
        kana: kana || kanji,
        romaji,
        meaning,
        notes: notes || undefined
      });
    });
  } catch (err: any) {
    errors.push({
      line: 1,
      text: jsonStr.slice(0, 100),
      reason: err?.message || "Gagal mengurai file JSON. Pastikan sintaks JSON valid."
    });
  }

  return {
    cards,
    errors,
    totalLines: cards.length + errors.length
  };
}

/**
 * Export cards into simple TXT format (kanji;kana;arti;romaji)
 */
export function exportDeckToTxt(cards: CustomCard[]): string {
  const header = "# MyKaado Deck Export\n# Format: kanji;kana;arti;romaji;notes\n";
  const body = cards.map(c => {
    const parts = [
      c.kanji || "",
      c.kana || "",
      c.meaning || "",
      c.romaji || "",
      c.notes || ""
    ];
    // Trim trailing empty parts
    while (parts.length > 3 && !parts[parts.length - 1]) {
      parts.pop();
    }
    return parts.join(";");
  }).join("\n");

  return header + body;
}

/**
 * Export deck and cards into JSON format
 */
export function exportDeckToJson(deck: CustomDeck, cards: CustomCard[]): string {
  const exportPayload = {
    version: 1,
    exported_at: new Date().toISOString(),
    deck: {
      name: deck.name,
      description: deck.description,
      color: deck.color
    },
    cards: cards.map(c => ({
      kanji: c.kanji,
      kana: c.kana,
      romaji: c.romaji,
      meaning: c.meaning,
      notes: c.notes
    }))
  };

  return JSON.stringify(exportPayload, null, 2);
}

/**
 * Trigger browser file download
 */
export function downloadFile(content: string, filename: string, type: "text/plain" | "application/json") {
  const blob = new Blob([content], { type: `${type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

