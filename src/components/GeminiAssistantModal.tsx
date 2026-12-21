import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, RotateCcw, Send, X } from 'lucide-react';

interface GeminiMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  steps?: unknown[];
}

interface GeminiAssistantModalProps {
  open: boolean;
  onClose: () => void;
}

export function GeminiSparkleIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="jcode-gemini-grad" x1="0" y1="0" x2="28" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#4285F4" />
          <stop offset="48%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <path
        d="M14 2C14.7 8.4 19.6 13.3 26 14C19.6 14.7 14.7 19.6 14 26C13.3 19.6 8.4 14.7 2 14C8.4 13.3 13.3 8.4 14 2Z"
        fill="url(#jcode-gemini-grad)"
      />
    </svg>
  );
}

const STARTER_PROMPTS = [
  'Draft a short friendly reply',
  'Summarize an idea in 3 bullets',
  'Translate "See you soon" to Spanish & Arabic',
];

export function GeminiAssistantModal({ open, onClose }: GeminiAssistantModalProps) {
  const [messages, setMessages] = useState<GeminiMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (open) {
      window.setTimeout(() => inputRef.current?.focus(), 80);
    }
  }, [open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, loading, open]);

  if (!open) return null;

  const sendPrompt = async (promptText: string) => {
    const clean = promptText.trim();
    if (!clean || loading) return;

    setErrorMsg(null);
    const userMsg: GeminiMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const res = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: clean,
          history: messages.map((m) => ({
            role: m.role,
            text: m.text,
            ...(m.steps ? { steps: m.steps } : {}),
          })),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        reply?: string;
        steps?: unknown[];
        error?: string;
      };
      if (!res.ok || !data.reply) {
        throw new Error(data.error || `Request failed (${res.status}).`);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `m_${Date.now()}`,
          role: 'model',
          text: data.reply as string,
          steps: data.steps,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach Gemini AI.');
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (msg: GeminiMessage) => {
    try {
      await navigator.clipboard.writeText(msg.text);
      setCopiedId(msg.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === msg.id ? null : prev)), 1500);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gemini AI"
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md h-[82dvh] sm:h-[600px] bg-white dark:bg-[#111b21] sm:rounded-2xl rounded-t-2xl border border-neutral-200 dark:border-neutral-800 shadow-2xl flex flex-col overflow-hidden animate-wa-pop"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3 bg-[#f0f2f5] dark:bg-[#202c33] border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full p-[2px] bg-gradient-to-tr from-[#4285F4] via-[#8B5CF6] to-[#EC4899] shrink-0">
              <div className="w-full h-full rounded-full bg-white dark:bg-[#111b21] flex items-center justify-center">
                <GeminiSparkleIcon className="w-4 h-4" />
              </div>
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef] truncate">
                Gemini AI
              </h2>
              <p className="text-[11px] text-neutral-500 dark:text-[#8696a0] truncate">
                Quick assistant · Not saved to chats
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMessages([]);
                  setErrorMsg(null);
                }}
                title="Clear conversation"
                aria-label="Clear conversation"
                className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-neutral-600 dark:text-[#aebac1]"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Gemini AI"
              className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-neutral-600 dark:text-[#aebac1]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3 bg-[#efeae2]/50 dark:bg-[#0b141a]">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-4">
              <div className="w-12 h-12 rounded-full p-[2px] bg-gradient-to-tr from-[#4285F4] via-[#8B5CF6] to-[#EC4899]">
                <div className="w-full h-full rounded-full bg-white dark:bg-[#111b21] flex items-center justify-center">
                  <GeminiSparkleIcon className="w-6 h-6" />
                </div>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-neutral-900 dark:text-[#e9edef]">
                  Ask Gemini anything
                </h3>
                <p className="text-xs text-neutral-500 dark:text-[#8696a0] mt-1">
                  Get quick answers, message drafts, or translations without cluttering your chat list.
                </p>
              </div>
              <div className="flex flex-col gap-1.5 w-full max-w-xs">
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => void sendPrompt(p)}
                    className="px-3 py-2 rounded-xl bg-white dark:bg-[#202c33] hover:bg-neutral-50 dark:hover:bg-[#2a3942] border border-neutral-200 dark:border-neutral-700/80 text-xs text-neutral-700 dark:text-[#e9edef] text-left transition-colors"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`group relative max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-relaxed whitespace-pre-wrap break-words shadow-xs ${
                    msg.role === 'user'
                      ? 'bg-[#d9fdd3] dark:bg-[#005c4b] text-neutral-900 dark:text-[#e9edef] rounded-tr-sm'
                      : 'bg-white dark:bg-[#202c33] text-neutral-900 dark:text-[#e9edef] rounded-tl-sm border border-neutral-200/70 dark:border-neutral-700/50'
                  }`}
                >
                  {msg.text}
                  {msg.role === 'model' && (
                    <button
                      type="button"
                      onClick={() => void handleCopy(msg)}
                      title="Copy reply"
                      aria-label="Copy reply"
                      className="mt-1.5 flex items-center gap-1 text-[10px] text-neutral-400 hover:text-neutral-700 dark:hover:text-[#e9edef]"
                    >
                      {copiedId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-[#00a884]" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          Copy
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="px-4 py-2.5 rounded-2xl rounded-tl-sm bg-white dark:bg-[#202c33] border border-neutral-200/70 dark:border-neutral-700/50 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#4285F4] animate-bounce [animation-delay:-0.2s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] animate-bounce [animation-delay:-0.1s]" />
                <span className="w-1.5 h-1.5 rounded-full bg-[#EC4899] animate-bounce" />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="px-3 py-2.5 pb-safe bg-[#f0f2f5] dark:bg-[#202c33] border-t border-neutral-200 dark:border-neutral-800 flex items-end gap-2 shrink-0"
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendPrompt(input);
              }
            }}
            placeholder="Ask Gemini AI..."
            className="flex-1 max-h-24 resize-none px-3.5 py-2 rounded-2xl bg-white dark:bg-[#2a3942] text-sm text-neutral-900 dark:text-[#e9edef] placeholder:text-neutral-500 dark:placeholder:text-[#8696a0] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="Send to Gemini AI"
            className="w-10 h-10 rounded-full bg-gradient-to-tr from-[#4285F4] via-[#8B5CF6] to-[#EC4899] text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition-opacity"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
