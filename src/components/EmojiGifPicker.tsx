import { useMemo, useState } from 'react';
import { Search, Smile, Sparkles, Sticker } from 'lucide-react';

interface EmojiGifPickerProps {
  onSelectEmoji: (emoji: string) => void;
  onSelectGif: (gif: { id: string; title: string; svgDataUrl: string }) => void;
  onSelectSticker: (sticker: { id: string; title: string; svgDataUrl: string }) => void;
}

const EMOJI_CATEGORIES = [
  {
    name: 'Smileys',
    items: ['😀', '😂', '🥹', '😍', '🥰', '😎', '🤩', '🥳', '🤔', '🤗', '😴', '🤯', '😭', '🙏', '👏', '🔥', '❤️', '✨', '🎉', '👍', '👎', '💯', '🚀', '☕'],
  },
  {
    name: 'Gestures & People',
    items: ['👋', '🙌', '🤝', '✌️', '🤞', '💪', '🫶', '👌', '🤌', '👀', '🧠', '💬', '🎧', '📸', '🎬', '🗺️', '🏔️', '🥐', '🍕', '🌿', '☀️', '🌙', '⭐', '⚡'],
  },
];

function svgToDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

const STICKERS = [
  {
    id: 'dino_love',
    title: 'Happy Dino',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" rx="24" fill="transparent"/><path d="M52 132c-8 0-12-6-10-14l8-42c3-20 18-36 38-36 16 0 28 10 30 26 1 10-4 18-12 22l12 18c4 6 0 14-8 14H52z" fill="#34d399" stroke="#065f46" stroke-width="4"/><circle cx="96" cy="60" r="4" fill="#064e3b"/><path d="M72 78c6 6 16 6 22 0" stroke="#064e3b" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M126 42c6-8 18-2 16 8-2 8-14 14-16 16-2-2-14-8-16-16-2-10 10-16 16-8z" fill="#fb7185"/></svg>`
    ),
  },
  {
    id: 'coffee_buddy',
    title: 'Coffee Buddy',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><path d="M44 48h72l-8 82c-1 8-8 14-16 14H68c-8 0-15-6-16-14L44 48z" fill="#fef3c7" stroke="#78350f" stroke-width="4"/><path d="M38 40h84c4 0 8 4 8 8H30c0-4 4-8 8-8z" fill="#d97706" stroke="#78350f" stroke-width="4"/><circle cx="68" cy="86" r="5" fill="#451a03"/><circle cx="92" cy="86" r="5" fill="#451a03"/><path d="M70 102c6 7 14 7 20 0" stroke="#451a03" stroke-width="4" stroke-linecap="round" fill="none"/><path d="M58 26c0-8 8-10 8-18M80 26c0-8 8-10 8-18M102 26c0-8 8-10 8-18" stroke="#92400e" stroke-width="3" stroke-linecap="round"/></svg>`
    ),
  },
  {
    id: 'rocket_go',
    title: 'Ship It',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><path d="M80 18c22 20 30 50 26 84H54c-4-34 4-64 26-84z" fill="#f8fafc" stroke="#0f172a" stroke-width="4"/><circle cx="80" cy="64" r="14" fill="#38bdf8" stroke="#0f172a" stroke-width="4"/><path d="M54 88l-18 18 18 4zM106 88l18 18-18 4z" fill="#ef4444" stroke="#0f172a" stroke-width="4"/><path d="M68 106c2 18 12 30 12 30s10-12 12-30z" fill="#f59e0b"/></svg>`
    ),
  },
  {
    id: 'thumbs_spark',
    title: 'Awesome',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><circle cx="80" cy="80" r="56" fill="#00a884"/><path d="M58 84l14 14 32-36" stroke="#ffffff" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`
    ),
  },
];

const GIF_CARDS = [
  {
    id: 'gif_celebrate',
    title: 'Celebrate',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><defs><linearGradient id="g1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#059669"/><stop offset="100%" stop-color="#0d9488"/></linearGradient></defs><rect width="280" height="160" rx="16" fill="url(#g1)"/><circle cx="50" cy="36" r="6" fill="#fde047"><animate attributeName="cy" values="36;26;36" dur="1.4s" repeatCount="indefinite"/></circle><circle cx="230" cy="40" r="7" fill="#fda4af"><animate attributeName="cy" values="40;54;40" dur="1.6s" repeatCount="indefinite"/></circle><circle cx="210" cy="124" r="5" fill="#93c5fd"/><text x="140" y="88" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="26" fill="#ffffff">CELEBRATE!</text></svg>`
    ),
  },
  {
    id: 'gif_omw',
    title: 'On My Way',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><defs><linearGradient id="g2" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#0284c7"/><stop offset="100%" stop-color="#2563eb"/></linearGradient></defs><rect width="280" height="160" rx="16" fill="url(#g2)"/><path d="M24 118h232" stroke="#ffffff" stroke-opacity="0.35" stroke-width="3" stroke-dasharray="10 8"/><text x="140" y="76" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="24" fill="#ffffff">ON MY WAY</text><text x="140" y="104" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#e0f2fe">Be there in 5</text></svg>`
    ),
  },
  {
    id: 'gif_coffee',
    title: 'Coffee Break',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><rect width="280" height="160" rx="16" fill="#78350f"/><text x="140" y="78" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="24" fill="#fef3c7">COFFEE BREAK</text><text x="140" y="106" text-anchor="middle" font-family="sans-serif" font-size="14" fill="#fde68a">Refueling now</text></svg>`
    ),
  },
  {
    id: 'gif_yes',
    title: '100% Yes',
    svgDataUrl: svgToDataUrl(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 160"><rect width="280" height="160" rx="16" fill="#111827"/><circle cx="140" cy="80" r="52" fill="#00a884" fill-opacity="0.22"/><text x="140" y="88" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="28" fill="#34d399">100% YES</text></svg>`
    ),
  },
];

export function EmojiGifPicker({ onSelectEmoji, onSelectGif, onSelectSticker }: EmojiGifPickerProps) {
  const [tab, setTab] = useState<'emoji' | 'gif' | 'sticker'>('emoji');
  const [query, setQuery] = useState('');

  const filteredGifs = useMemo(
    () => GIF_CARDS.filter((g) => g.title.toLowerCase().includes(query.trim().toLowerCase())),
    [query]
  );

  const filteredStickers = useMemo(
    () => STICKERS.filter((s) => s.title.toLowerCase().includes(query.trim().toLowerCase())),
    [query]
  );

  return (
    <div className="w-full max-w-[340px] sm:w-96 sm:max-w-none bg-white dark:bg-[#233138] border border-neutral-200 dark:border-neutral-700 rounded-2xl shadow-xl overflow-hidden animate-wa-pop">
      <div className="flex items-center gap-1 p-2 border-b border-neutral-200 dark:border-neutral-700">
        <button
          type="button"
          onClick={() => setTab('emoji')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'emoji'
              ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
              : 'text-neutral-600 dark:text-[#8696a0] hover:bg-neutral-100 dark:hover:bg-[#2a3942]'
          }`}
        >
          <Smile className="w-3.5 h-3.5" />
          Emoji
        </button>
        <button
          type="button"
          onClick={() => setTab('gif')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'gif'
              ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
              : 'text-neutral-600 dark:text-[#8696a0] hover:bg-neutral-100 dark:hover:bg-[#2a3942]'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          GIFs
        </button>
        <button
          type="button"
          onClick={() => setTab('sticker')}
          className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors ${
            tab === 'sticker'
              ? 'bg-[#00a884]/15 text-[#008069] dark:text-[#25d366]'
              : 'text-neutral-600 dark:text-[#8696a0] hover:bg-neutral-100 dark:hover:bg-[#2a3942]'
          }`}
        >
          <Sticker className="w-3.5 h-3.5" />
          Stickers
        </button>
      </div>

      {tab !== 'emoji' && (
        <div className="p-2 border-b border-neutral-100 dark:border-neutral-800">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${tab === 'gif' ? 'GIFs' : 'Stickers'}...`}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-neutral-100 dark:bg-[#111b21] text-xs text-neutral-900 dark:text-[#e9edef] focus:outline-none"
            />
          </div>
        </div>
      )}

      <div className="p-3 max-h-64 overflow-y-auto">
        {tab === 'emoji' && (
          <div className="space-y-3">
            {EMOJI_CATEGORIES.map((cat) => (
              <div key={cat.name}>
                <div className="text-[11px] font-medium text-neutral-500 dark:text-[#8696a0] mb-1.5">
                  {cat.name}
                </div>
                <div className="grid grid-cols-8 gap-1">
                  {cat.items.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => onSelectEmoji(em)}
                      className="h-8 w-8 rounded-lg hover:bg-neutral-100 dark:hover:bg-[#2a3942] flex items-center justify-center text-lg transition-transform active:scale-90"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === 'gif' && (
          <div className="grid grid-cols-2 gap-2">
            {filteredGifs.map((gif) => (
              <button
                key={gif.id}
                type="button"
                onClick={() => onSelectGif(gif)}
                className="rounded-xl overflow-hidden border border-neutral-200 dark:border-neutral-700 hover:ring-2 hover:ring-[#00a884] transition-all text-left"
              >
                <img src={gif.svgDataUrl} alt={gif.title} className="w-full h-20 object-cover" />
              </button>
            ))}
          </div>
        )}

        {tab === 'sticker' && (
          <div className="grid grid-cols-2 gap-3">
            {filteredStickers.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => onSelectSticker(st)}
                className="p-2 rounded-xl hover:bg-neutral-100 dark:hover:bg-[#2a3942] flex flex-col items-center gap-1 transition-colors"
              >
                <img src={st.svgDataUrl} alt={st.title} className="w-20 h-20 object-contain" />
                <span className="text-[11px] text-neutral-600 dark:text-[#8696a0]">{st.title}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
