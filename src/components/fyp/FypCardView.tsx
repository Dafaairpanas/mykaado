import { Bookmark, ChevronDown, Eye, EyeOff, Flame, Sparkles, Volume2 } from 'lucide-react';
import type { FypFeedCard } from '@/lib/fyp-engine';

interface FypCardViewProps {
  card: FypFeedCard;
  isRevealed: boolean;
  quizChoice: number | undefined;
  isBookmarked: boolean;
  onToggleReveal: () => void;
  onSelectQuiz: (optionIdx: 0 | 1) => void;
  onReplayAudio: () => void;
  onToggleBookmark: () => void;
  onNextCard: () => void;
}

const CARD_BG_BY_TYPE: Record<FypFeedCard['type'], string> = {
  context: 'from-zinc-950 via-zinc-900 to-slate-950',
  quiz: 'from-indigo-950 via-zinc-950 to-slate-950',
  kanji_decomp: 'from-emerald-950/90 via-zinc-950 to-stone-950',
  surprise: 'from-amber-950/80 via-zinc-950 to-rose-950/60',
  streak: 'from-lime-950/80 via-zinc-950 to-emerald-950',
};

export function FypCardView({
  card,
  isRevealed,
  quizChoice,
  isBookmarked,
  onToggleReveal,
  onSelectQuiz,
  onReplayAudio,
  onToggleBookmark,
  onNextCard,
}: FypCardViewProps) {
  const canBookmark = card.type !== 'streak';

  return (
    <section
      data-uid={card.uid}
      className={`h-[100dvh] w-full snap-start snap-always relative flex flex-col justify-center bg-gradient-to-b ${CARD_BG_BY_TYPE[card.type]} select-none overflow-hidden`}
    >
      {/* Main Tappable Content Area */}
      <div
        onClick={() => {
          if (card.type === 'context' || card.type === 'kanji_decomp' || card.type === 'surprise') {
            onToggleReveal();
          }
        }}
        className="flex-1 flex flex-col justify-center px-6 pr-20 pt-16 pb-10 cursor-pointer"
      >
        {/* 1. CONTEXT CARD (60%) */}
        {card.type === 'context' && (
          <div className="space-y-6">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-lime-400/15 text-lime-300 border border-lime-400/30">
                {card.data.level}
              </span>
              <span className="text-xs text-zinc-400 font-medium">{card.data.sourceLabel}</span>
            </div>

            <p className="jp-text text-3xl sm:text-4xl leading-[1.55] font-normal text-white tracking-wide">
              {card.data.jp}
            </p>

            {!isRevealed ? (
              <p className="text-xs text-zinc-500 flex items-center gap-1.5 pt-2">
                <Eye className="w-3.5 h-3.5" />
                Tap layar untuk intip arti, bacaan &amp; catatan bunpou
              </p>
            ) : (
              <div className="space-y-3.5 pt-3 border-t border-white/10 animate-fade-in-up">
                <p className="text-lg font-semibold text-zinc-100 leading-snug">
                  {card.data.meaning}
                </p>

                {(card.data.vocabHints?.length ?? 0) > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {card.data.vocabHints?.map((h) => (
                      <span
                        key={h.word}
                        className="px-2.5 py-1 rounded-lg bg-white/8 border border-white/10 text-xs text-zinc-200"
                      >
                        <strong className="jp-text font-normal text-lime-300">{h.word}</strong>{' '}
                        <span className="text-zinc-400">({h.reading})</span> · {h.meaning}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs text-zinc-400 leading-relaxed bg-white/5 px-3 py-2 rounded-lg border border-white/10">
                  {card.data.grammarNote}
                </p>
              </div>
            )}
          </div>
        )}

        {/* 2. 1-TAP QUIZ CARD (20%) */}
        {card.type === 'quiz' && (
          <div className="space-y-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-400/20 text-indigo-300 border border-indigo-400/30">
                Tebak Cepat 1-Tap · {card.data.level}
              </span>
            </div>

            <div className="space-y-3">
              <p className="text-sm text-zinc-300 font-medium">{card.data.promptId}</p>
              <p className="jp-text text-2xl sm:text-3xl leading-[1.6] text-white">
                {quizChoice !== undefined ? card.data.fullSentence : card.data.sentenceWithBlank}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2.5">
              {card.data.options.map((opt, idx) => {
                const optionIdx = idx as 0 | 1;
                const answered = quizChoice !== undefined;
                const isCorrect = optionIdx === card.data.correctIndex;
                const isPicked = quizChoice === optionIdx;

                let btnClass =
                  'bg-white/8 border-white/15 text-white hover:bg-white/15 active:scale-[0.98]';
                if (answered) {
                  if (isCorrect) {
                    btnClass = 'bg-emerald-500/25 border-emerald-400 text-emerald-200';
                  } else if (isPicked) {
                    btnClass = 'bg-rose-500/20 border-rose-400/70 text-rose-200';
                  } else {
                    btnClass = 'bg-white/5 border-white/10 text-zinc-500';
                  }
                }

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={answered}
                    onClick={() => onSelectQuiz(optionIdx)}
                    className={`w-full text-left px-4 py-3.5 rounded-xl border font-semibold transition-all cursor-pointer disabled:cursor-default flex items-center justify-between ${btnClass}`}
                  >
                    <span className="jp-text text-xl">
                      <span className="text-xs font-sans mr-2.5 opacity-60">
                        {idx === 0 ? 'A' : 'B'}
                      </span>
                      {opt}
                    </span>
                    {answered && isCorrect && <span className="text-xs font-bold">Benar</span>}
                  </button>
                );
              })}
            </div>

            {quizChoice !== undefined && (
              <p className="text-xs text-zinc-300 leading-relaxed bg-white/8 px-3.5 py-2.5 rounded-xl border border-white/10 animate-fade-in-up">
                {card.data.explanation}
              </p>
            )}
          </div>
        )}

        {/* 3. KANJI VISUAL DECOMPOSITION CARD (10%) */}
        {card.type === 'kanji_decomp' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-400/20 text-emerald-300 border border-emerald-400/30">
                Bedah Kanji Visual · {card.data.level}
              </span>
            </div>

            <div className="flex items-center gap-5">
              <div className="w-24 h-24 rounded-2xl bg-white/8 border border-white/15 flex items-center justify-center shrink-0">
                <span className="jp-text text-6xl text-white">{card.data.kanji}</span>
              </div>
              <div className="space-y-1">
                <p className="text-2xl font-bold text-white">{card.data.meaning}</p>
                <p className="text-xs text-zinc-400">
                  On: <span className="jp-text text-zinc-200">{card.data.onyomi}</span> · Kun:{' '}
                  <span className="jp-text text-zinc-200">{card.data.kunyomi}</span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {card.data.radicals.map((rad, idx) => (
                <div key={rad} className="flex items-center gap-2">
                  <span className="px-3 py-1.5 rounded-lg bg-emerald-400/15 border border-emerald-400/30 text-xs font-semibold text-emerald-200">
                    {rad}
                  </span>
                  {idx < card.data.radicals.length - 1 && (
                    <span className="text-zinc-500 font-bold">+</span>
                  )}
                </div>
              ))}
            </div>

            <p className="text-sm text-zinc-200 leading-relaxed bg-white/5 px-3.5 py-3 rounded-xl border border-white/10">
              {card.data.story}
            </p>

            {isRevealed ? (
              <div className="px-3.5 py-2.5 rounded-xl bg-white/8 border border-white/10 text-xs space-y-0.5 animate-fade-in-up">
                <p className="text-zinc-400">Contoh kosakata:</p>
                <p className="text-sm text-white">
                  <span className="jp-text text-lg text-emerald-300 mr-2">
                    {card.data.exampleWord}
                  </span>
                  ({card.data.exampleReading}) — {card.data.exampleMeaning}
                </p>
              </div>
            ) : (
              <p className="text-xs text-zinc-500 flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5" />
                Tap untuk lihat contoh kosakata
              </p>
            )}
          </div>
        )}

        {/* 4. SURPRISE / SLANG CARD (10%) */}
        {card.type === 'surprise' && (
          <div className="space-y-5">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/30 inline-flex items-center gap-1">
                <Sparkles className="w-3 h-3" />
                {card.data.tag}
              </span>
            </div>

            <p className="jp-text text-4xl sm:text-5xl text-white leading-snug">
              {card.data.jp}
            </p>

            {!isRevealed ? (
              <p className="text-xs text-zinc-500 flex items-center gap-1.5 pt-2">
                <Eye className="w-3.5 h-3.5" />
                Tap layar untuk tahu artinya
              </p>
            ) : (
              <div className="space-y-2.5 pt-3 border-t border-white/10 animate-fade-in-up">
                <p className="text-xs text-amber-300 jp-text">{card.data.reading}</p>
                <p className="text-xl font-bold text-white">{card.data.meaning}</p>
                <p className="text-xs text-zinc-300 leading-relaxed bg-white/5 px-3 py-2.5 rounded-xl border border-white/10">
                  {card.data.note}
                </p>
              </div>
            )}
          </div>
        )}

        {/* 5. STREAK MILESTONE CARD */}
        {card.type === 'streak' && (
          <div className="text-center space-y-4">
            <div className="w-16 h-16 mx-auto rounded-full bg-lime-400/20 border border-lime-400/40 flex items-center justify-center">
              <Flame className="w-8 h-8 text-lime-300" />
            </div>
            <p className="text-xs uppercase tracking-widest text-lime-300 font-bold">
              Streak Dopamin
            </p>
            <h2 className="text-3xl font-extrabold text-white">{card.data.title}</h2>
            <p className="text-sm text-zinc-300 max-w-xs mx-auto leading-relaxed">
              {card.data.subtitle}
            </p>
            <p className="text-xs text-zinc-500 pt-2">Geser ke atas untuk lanjut scroll santai</p>
          </div>
        )}
      </div>

      {/* Right-Side TikTok Action Rail */}
      <div
        className="absolute right-3 bottom-20 flex flex-col items-center gap-4 z-20"
        onClick={(e) => e.stopPropagation()}
      >
        {card.type !== 'streak' && (
          <button
            type="button"
            onClick={onReplayAudio}
            title="Putar ulang audio"
            className="w-11 h-11 rounded-full bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/20 active:scale-90 transition-all cursor-pointer"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        )}

        {(card.type === 'context' || card.type === 'kanji_decomp' || card.type === 'surprise') && (
          <button
            type="button"
            onClick={onToggleReveal}
            title="Intip arti & catatan"
            className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
              isRevealed
                ? 'bg-lime-400/25 border-lime-400 text-lime-300'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            }`}
          >
            {isRevealed ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
          </button>
        )}

        {canBookmark && (
          <button
            type="button"
            onClick={onToggleBookmark}
            title="Simpan ke Dek Utama"
            className={`w-11 h-11 rounded-full backdrop-blur-md border flex items-center justify-center active:scale-90 transition-all cursor-pointer ${
              isBookmarked
                ? 'bg-amber-400 text-zinc-950 border-amber-300'
                : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
            }`}
          >
            <Bookmark className="w-5 h-5" fill={isBookmarked ? 'currentColor' : 'none'} />
          </button>
        )}

        <button
          type="button"
          onClick={onNextCard}
          title="Kartu berikutnya"
          className="w-11 h-11 rounded-full bg-white/10 backdrop-blur-md border border-white/15 flex items-center justify-center text-white hover:bg-white/20 active:scale-90 transition-all cursor-pointer"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>
    </section>
  );
}
