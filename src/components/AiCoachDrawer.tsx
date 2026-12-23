import { useRef, useState } from 'react';
import { Send, Shield, Sparkles, Square, X } from 'lucide-react';
import type { EndurainLiveSnapshot } from '../endurain/types';
import {
  COACH_PRIVACY_AND_SAFETY_NOTICE,
  COACH_QUICK_PROMPTS,
  streamCoachAdvice,
} from '../nimi/coach';

interface AiCoachDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly snapshot: EndurainLiveSnapshot | null;
}

export function AiCoachDrawer({ open, onClose, snapshot }: AiCoachDrawerProps) {
  const [prompt, setPrompt] = useState('');
  const [output, setOutput] = useState('');
  const [status, setStatus] = useState<'idle' | 'streaming' | 'error' | 'connection-required'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  if (!open) return null;

  const runPrompt = async (text: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setOutput('');
    setErrorMessage(null);
    setStatus('streaming');

    const result = await streamCoachAdvice({
      prompt: text,
      snapshot,
      signal: controller.signal,
      onDelta: (_chunk, fullText) => setOutput(fullText),
    });

    if (result.status === 'completed') {
      setOutput(result.text);
      setStatus('idle');
    } else if (result.status === 'canceled') {
      setStatus('idle');
    } else if (result.status === 'connection-required') {
      setStatus('connection-required');
    } else {
      setErrorMessage(result.message);
      setStatus('error');
    }
  };

  return (
    <aside className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-[var(--bg-card)] border-l border-[var(--border-strong)] shadow-xl flex flex-col">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--brand)]" />
          <h2 className="font-semibold text-sm">On-Device AI Training Coach</h2>
        </div>
        <div className="flex items-center gap-2">
          <nimi-model-pill slot-id="coach" />
          <button
            type="button"
            onClick={() => {
              abortRef.current?.abort();
              onClose();
            }}
            aria-label="Close AI Training Coach"
            className="p-1 rounded hover:bg-[var(--bg-subtle)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="px-4 py-2.5 bg-[var(--brand-soft)] border-b border-[var(--border-subtle)] text-xs text-[var(--brand-soft-text)] flex items-start gap-2">
        <Shield className="h-4 w-4 shrink-0 mt-0.5" />
        <span>{COACH_PRIVACY_AND_SAFETY_NOTICE}</span>
      </div>

      <div className="p-4 flex-1 overflow-y-auto space-y-3">
        <div className="flex flex-wrap gap-2">
          {COACH_QUICK_PROMPTS.map((item) => (
            <button
              key={item.id}
              type="button"
              disabled={status === 'streaming'}
              onClick={() => {
                setPrompt(item.prompt);
                void runPrompt(item.prompt);
              }}
              className="text-xs px-2.5 py-1.5 rounded-lg border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
            >
              {item.label}
            </button>
          ))}
        </div>

        {status === 'connection-required' && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
            Configure a local Nimi model in the pill above to run the on-device AI Training Coach.
          </div>
        )}

        {errorMessage && (
          <div className="rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            {errorMessage}
          </div>
        )}

        {output && (
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-sm whitespace-pre-wrap leading-relaxed">
            {output}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) void runPrompt(prompt);
        }}
        className="p-3 border-t border-[var(--border-subtle)] flex items-end gap-2"
      >
        <textarea
          rows={2}
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Ask your local AI coach about load, pace, HR, or recovery..."
          className="flex-1 endurain-input px-3 py-2 text-sm resize-none"
        />
        {status === 'streaming' ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="p-2.5 rounded-lg bg-red-600 text-white"
            aria-label="Stop generation"
          >
            <Square className="h-4 w-4" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!prompt.trim()}
            className="p-2.5 rounded-lg bg-[var(--brand)] text-white disabled:opacity-50"
            aria-label="Send prompt"
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </form>
    </aside>
  );
}
