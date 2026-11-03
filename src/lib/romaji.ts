const KANA_MAP: Record<string, string> = {
  // Youon (digraphs)
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
  'ぢゃ': 'ja', 'ぢゅ': 'ju', 'ぢょ': 'jo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
  'ふぁ': 'fa', 'ふぃ': 'fi', 'ふぇ': 'fe', 'ふぉ': 'fo',
  'てぃ': 'ti', 'でぃ': 'di', 'どぅ': 'du',
  'うぃ': 'wi', 'うぇ': 'we', 'うぉ': 'wo',
  'ちぇ': 'che', 'じぇ': 'je', 'しぇ': 'she',
  'つぁ': 'tsa', 'つぃ': 'tsi', 'つぇ': 'tse', 'つぉ': 'tso',

  // Monographs
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'o', 'ん': 'n',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ゔ': 'vu',
  'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o',
  'ゃ': 'ya', 'ゅ': 'yu', 'ょ': 'yo'
};

export function katakanaToHiragana(str: string): string {
  return str.replace(/[\u30a1-\u30f6]/g, ch => String.fromCharCode(ch.charCodeAt(0) - 0x60));
}

export function kanaToRomaji(str: string): string {
  if (!str) return '';
  const hira = katakanaToHiragana(str);
  let res = '';
  let i = 0;
  while (i < hira.length) {
    if (hira[i] === 'っ') {
      if (i + 1 < hira.length) {
        const nextTwo = hira.substring(i + 1, i + 3);
        const nextOne = hira[i + 1];
        const nextRomaji = KANA_MAP[nextTwo] || KANA_MAP[nextOne];
        if (nextRomaji) {
          const firstChar = nextRomaji[0];
          res += (firstChar === 'c' ? 't' : firstChar);
        }
      }
      i++;
      continue;
    }
    if (hira[i] === 'ー') {
      const lastChar = res.length > 0 ? res[res.length - 1] : '';
      if (['a', 'i', 'u', 'e', 'o'].includes(lastChar)) {
        res += lastChar;
      } else {
        res += '-';
      }
      i++;
      continue;
    }
    if (i + 1 < hira.length) {
      const two = hira.substring(i, i + 2);
      if (KANA_MAP[two]) {
        res += KANA_MAP[two];
        i += 2;
        continue;
      }
    }
    if (KANA_MAP[hira[i]] !== undefined) {
      res += KANA_MAP[hira[i]];
      i++;
      continue;
    }
    if (hira[i] === '、' || hira[i] === '，') {
      res += ', ';
      i++;
      continue;
    }
    if (hira[i] === '・') {
      res += ' ';
      i++;
      continue;
    }
    res += hira[i];
    i++;
  }
  return res.replace(/\s+/g, ' ').trim();
}

