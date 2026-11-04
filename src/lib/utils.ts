import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Cek apakah teks mengandung setidaknya satu karakter Kanji Jepang
 * Mencakup CJK Unified Ideographs (\u4E00-\u9FAF), Extension A (\u3400-\u4DBF), dan Compatibility Ideographs (\uF900-\uFAFF)
 */
export function hasKanji(text?: string | null): boolean {
  if (!text) return false;
  return /[\u4E00-\u9FAF\u3400-\u4DBF\uF900-\uFAFF]/.test(text);
}
