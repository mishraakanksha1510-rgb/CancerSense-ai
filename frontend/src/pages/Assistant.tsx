import { Bot, ExternalLink, RotateCcw, Send, ShieldCheck, User } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api } from "../api/client";
import type { ChatResponse, ChatTurn } from "../api/types";
import { Badge, Button, ErrorState, Notice, PageHeader, cx } from "../components/ui";
import { useBackend } from "../context/BackendContext";

interface Message { role: "user" | "assistant"; content: string; meta?: ChatResponse }

const KEY = "cancersense.chat.v1";
const MAX_LEN = 2000;
const STARTERS = [
  "What is the difference between benign and malignant?",
  "How do I read the SHAP chart?",
  "What does the uncertain warning mean?",
  "How accurate is the model?",
];

/** Minimal, safe renderer for the assistant's markdown subset (**bold**, paragraphs, line breaks). */
function RichText({ text }: { text: string }) {
  const inline = (s: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i} className="text-ink">{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>);
  return (
    <>
      {text.split(/\n{2,}/).map((para, i) => (
        <p key={i} className={i ? "mt-2" : ""}>
          {para.split("\n").map((line, j) => <Fragment key={j}>{j > 0 && <br />}{inline(line)}</Fragment>)}
        </p>
      ))}
    </>
  );
}

function loadHistory(): Message[] {
  try { return JSON.parse(sessionStorage.getItem(KEY) || "[]") as Message[]; } catch { return []; }
}

export default function Assistant() {
  const { health } = useBackend();
  const [messages, setMessages] = useState<Message[]>(loadHistory);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ err: ApiError; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(messages)); } catch { /* ignore */ }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const send = async (text: string) => {
    const msg = text.trim().slice(0, MAX_LEN);
    if (!msg || sending) return;
    const history: ChatTurn[] = messages.slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setInput("");
    setError(null);
    setSending(true);
    try {
      const r = await api.chat(msg, history);
      setMessages((m) => [...m, { role: "assistant", content: r.answer, meta: r }]);
    } catch (e) {
      setMessages((m) => m.slice(0, -1)); // remove the unanswered message so it can be retried
      setError({ err: e as ApiError, text: msg });
      setInput(msg);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(input); };
  const lastMeta = [...messages].reverse().find((m) => m.meta)?.meta;
  const chatbot = health.data?.chatbot;
  const modeLabel = (mode?: string) => mode === "llm" ? `Claude (${chatbot?.model ?? "LLM"})` : "Local knowledge base";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="CancerSense Assistant"
        subtitle="Educational help with the dataset, models, metrics, SHAP, uncertainty and general breast-health awareness. It cannot see or change your prediction."
        actions={<>
          {chatbot && <Badge tone={chatbot.enabled ? "accent" : "neutral"}><Bot className="h-3 w-3" aria-hidden /> Backend mode: {chatbot.enabled ? `LLM · ${chatbot.model}` : "knowledge base"}</Badge>}
          {messages.length > 0 && <Button variant="ghost" onClick={() => { setMessages([]); setError(null); }}><RotateCcw className="h-4 w-4" aria-hidden /> New chat</Button>}
        </>}
      />

      <Notice tone="warn" title="Not medical advice">
        The assistant gives general educational information only. It cannot diagnose, interpret your symptoms or results, or
        recommend treatment. If you have a health concern, please speak with a qualified healthcare professional.
      </Notice>

      {health.error && <ErrorState error={health.error} onRetry={health.reload} />}

      <section className="card flex min-h-[28rem] flex-col p-0 sm:p-0" aria-label="Conversation">
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6" aria-live="polite" aria-busy={sending}>
          {messages.length === 0 && (
            <div className="py-8 text-center">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-brand to-accent/70 shadow-glow">
                <Bot className="h-6 w-6 text-white" aria-hidden />
              </div>
              <p className="mt-3 font-display text-lg text-ink">Ask about CancerSense AI</p>
              <div className="mx-auto mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
                {STARTERS.map((q) => (
                  <button key={q} onClick={() => void send(q)} disabled={!!health.error}
                    className="focus-ring rounded-full border border-card-line bg-card-raised px-3 py-1.5 text-xs text-ink-muted transition hover:border-brand/60 hover:text-ink disabled:opacity-50">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (
            <div key={i} className={cx("flex gap-3", m.role === "user" && "flex-row-reverse")}>
              <div className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", m.role === "user" ? "bg-card-raised" : "bg-gradient-to-br from-brand to-brand-deep")}>
                {m.role === "user" ? <User className="h-4 w-4 text-ink-muted" aria-hidden /> : <Bot className="h-4 w-4 text-white" aria-hidden />}
              </div>
              <div className={cx("max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                m.role === "user" ? "rounded-tr-sm bg-brand/20 text-ink" : "rounded-tl-sm border border-card-line bg-canvas/60 text-ink-muted")}>
                <span className="sr-only">{m.role === "user" ? "You said:" : "Assistant:"}</span>
                {m.role === "user" ? m.content : <RichText text={m.content} />}
                {m.meta && (
                  <div className="mt-3 space-y-2 border-t border-card-line pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={m.meta.mode === "llm" ? "accent" : "neutral"}>{modeLabel(m.meta.mode)}</Badge>
                      {m.meta.safety_flags.length > 0 && <Badge tone="warn"><ShieldCheck className="h-3 w-3" aria-hidden /> Safety boundary applied</Badge>}
                    </div>
                    {m.meta.sources.length > 0 && (
                      <ul className="space-y-1 text-xs">
                        {m.meta.sources.map((s) => (
                          <li key={s.id}>
                            <a href={s.url} target="_blank" rel="noopener noreferrer" className="focus-ring inline-flex items-start gap-1 rounded text-accent hover:underline">
                              <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" aria-hidden />{s.title}
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="text-[11px] text-ink-faint">{m.meta.disclaimer}</p>
                  </div>
                )}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex gap-3" role="status">
              <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-brand to-brand-deep"><Bot className="h-4 w-4 text-white" aria-hidden /></div>
              <div className="flex items-center gap-1 rounded-2xl border border-card-line bg-canvas/60 px-4 py-3">
                <span className="sr-only">Assistant is typing</span>
                {[0, 1, 2].map((d) => <span key={d} className="h-1.5 w-1.5 animate-bounce rounded-full bg-brand-soft" style={{ animationDelay: `${d * 120}ms` }} aria-hidden />)}
              </div>
            </div>
          )}
          {error && (
            <div className="space-y-2">
              <ErrorState error={error.err} />
              <Button variant="secondary" onClick={() => void send(error.text)}>Retry “{error.text.slice(0, 40)}{error.text.length > 40 ? "…" : ""}”</Button>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {lastMeta && lastMeta.suggested_questions.length > 0 && !sending && (
          <div className="flex flex-wrap gap-2 border-t border-card-line px-4 py-3 sm:px-6">
            {lastMeta.suggested_questions.map((q) => (
              <button key={q} onClick={() => void send(q)}
                className="focus-ring rounded-full border border-card-line px-3 py-1 text-xs text-ink-muted transition hover:border-brand/60 hover:text-ink">
                {q}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-card-line p-3 sm:p-4">
          <label htmlFor="chat-input" className="sr-only">Your question</label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            maxLength={MAX_LEN}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(input); } }}
            placeholder="Ask a question… (Enter to send, Shift+Enter for a new line)"
            className="input max-h-40 min-h-[2.5rem] resize-y"
          />
          <Button type="submit" loading={sending} disabled={!input.trim()} aria-label="Send message"><Send className="h-4 w-4" aria-hidden /></Button>
        </form>
        <p className="px-4 pb-3 text-right text-[11px] text-ink-faint sm:px-6">{input.length}/{MAX_LEN}</p>
      </section>
    </div>
  );
}
