import { Bot, ExternalLink, FileQuestion, RotateCcw, Send, ShieldCheck, User } from "lucide-react";
import { Fragment, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { ApiError, api } from "../api/client";
import type { AssistantMeta, ChatTurn, ResultContext } from "../api/types";
import { Badge, Button, ErrorState, Notice, PageHeader, cx } from "../components/ui";
import { useAnalysis, type Analysis } from "../context/AnalysisContext";
import { useBackend } from "../context/BackendContext";
import { featureLabel } from "../lib/features";
import { checkCards, modelLabel, overallReliability } from "../lib/reliability";

interface Message { role: "user" | "assistant"; content: string; meta?: AssistantMeta; streaming?: boolean }

const KEY = "cancersense.chat.v2";
const RESULT_QUESTION = "Why did I get a warning?";

/** The current result as context for the assistant: only values the backend returned for this analysis. */
async function buildContext(a: Analysis): Promise<ResultContext> {
  const p = a.prediction, c = a.comparison;
  const rel = overallReliability(p, c);
  const probs = c ? c.models.map((m) => ({ model: m.model_display_name, probability_malignant: m.probability_malignant }))
    : [{ model: p.model_display_name, probability_malignant: p.probability.malignant }];
  let top_shap: ResultContext["top_shap"] = [];
  try {
    const ex = await api.explain(a.features, a.model, 5);
    top_shap = ex.top_contributions.slice(0, 5).map((t) => ({
      feature: featureLabel(t.feature), shap_value: t.shap_value, direction: t.shap_value >= 0 ? "malignant" : "benign" }));
  } catch { /* context without SHAP is still useful */ }
  return {
    primary_model: p.model_display_name,
    reliability: rel.level,
    model_probabilities: probs.map((m) => ({ model: m.model.replace("Support Vector Machine (RBF kernel)", "SVM"),
      label: rel.show_probability ? modelLabel(m.probability_malignant).text : "withheld (unfamiliar input)",
      probability_malignant: rel.show_probability ? m.probability_malignant : null })),
    checks_fired: checkCards(p, c).map((k) => ({ id: k.id, title: k.title, message: `${k.big.replace(/[“”]/g, "")} ${k.small}`.slice(0, 300) })),
    top_shap,
    test_sample_label: a.testSample?.label ?? null,
  };
}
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
          {para.split("\n").map((line, j) => <Fragment key={j}>{j > 0 && <br />}{line.startsWith("- ") ? <>• {inline(line.slice(2))}</> : inline(line)}</Fragment>)}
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
  const { analysis } = useAnalysis();
  const [messages, setMessages] = useState<Message[]>(loadHistory);
  const [useResult, setUseResult] = useState(true);
  const ctxCache = useRef<{ key: string; ctx: ResultContext } | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ err: ApiError; text: string } | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    try { sessionStorage.setItem(KEY, JSON.stringify(messages)); } catch { /* ignore */ }
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const send = async (text: string, withResult = false) => {
    const msg = text.trim().slice(0, MAX_LEN);
    if (!msg || sending) return;
    const history: ChatTurn[] = messages.filter((m) => m.content).slice(-20).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setInput("");
    setError(null);
    setSending(true);
    let started = false;
    try {
      let context: ResultContext | null = null;
      if (analysis && (withResult || useResult)) {
        if (ctxCache.current?.key !== analysis.submittedAt) ctxCache.current = { key: analysis.submittedAt, ctx: await buildContext(analysis) };
        context = ctxCache.current.ctx;
      }
      await api.assistantChat(msg, history, context,
        (meta) => { started = true; setMessages((m) => [...m, { role: "assistant", content: "", meta, streaming: true }]); },
        (delta) => setMessages((m) => {
          const last = m[m.length - 1];
          return last?.role === "assistant" ? [...m.slice(0, -1), { ...last, content: last.content + delta }] : m;
        }));
      setMessages((m) => m.map((x, i) => i === m.length - 1 ? { ...x, streaming: false } : x));
    } catch (e) {
      // remove the unanswered message (and any partial answer) so it can be retried
      setMessages((m) => (started ? m.slice(0, -2) : m.slice(0, -1)));
      setError({ err: e as ApiError, text: msg });
      setInput(msg);
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(input); };
  const lastMeta = [...messages].reverse().find((m) => m.meta)?.meta;
  // Mode: the backend's assistant status, corrected by the mode the latest answer actually used (e.g. LLM fallback).
  const backendLlm = health.data?.assistant?.enabled ?? health.data?.chatbot?.enabled ?? false;
  const llmActive = lastMeta ? lastMeta.mode === "llm" : backendLlm;
  const modeLabel = (mode?: string) => mode === "llm" ? "AI assistant" : "Knowledge base mode";

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Help Assistant"
        subtitle={llmActive
          ? "An AI language model answers from a curated, sourced knowledge base and your current result. Educational only; it cannot diagnose or change your result."
          : "Answers come from a curated, sourced knowledge base (no AI language model is active). Educational help with the dataset, models, SHAP, reliability checks and general breast-health awareness. It cannot diagnose or change your result."}
        actions={<>
          {health.data && <Badge tone={llmActive ? "accent" : "neutral"}><Bot className="h-3 w-3" aria-hidden /> {llmActive ? "AI assistant" : "Knowledge base mode"}</Badge>}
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
                <Bot className="h-6 w-6 text-canvas" aria-hidden />
              </div>
              <p className="mt-3 font-display text-lg text-ink">Ask about CancerSense AI</p>
              <div className="mx-auto mt-4 flex max-w-2xl flex-wrap justify-center gap-2">
                {analysis && (
                  <button onClick={() => void send(RESULT_QUESTION, true)} disabled={!!health.error}
                    className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-brand bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-deep transition hover:bg-brand-soft/70 disabled:opacity-50">
                    <FileQuestion className="h-3.5 w-3.5" aria-hidden /> Ask about my result
                  </button>
                )}
                {STARTERS.map((q) => (
                  <button key={q} onClick={() => void send(q)} disabled={!!health.error}
                    className="focus-ring rounded-full border border-card-line bg-card-raised px-3 py-1.5 text-xs text-ink-muted transition hover:border-brand/60 hover:text-ink disabled:opacity-50">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m, i) => (m.role === "assistant" && !m.content) ? null : (
            <div key={i} className={cx("flex gap-3", m.role === "user" && "flex-row-reverse")}>
              <div className={cx("grid h-8 w-8 shrink-0 place-items-center rounded-full", m.role === "user" ? "bg-card-raised" : "bg-gradient-to-br from-brand to-brand-deep")}>
                {m.role === "user" ? <User className="h-4 w-4 text-ink-muted" aria-hidden /> : <Bot className="h-4 w-4 text-canvas" aria-hidden />}
              </div>
              <div className={cx("max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                m.role === "user" ? "rounded-tr-sm bg-brand/20 text-ink" : "rounded-tl-sm border border-card-line bg-canvas/60 text-ink-muted")}>
                <span className="sr-only">{m.role === "user" ? "You said:" : "Assistant:"}</span>
                {m.role === "user" ? m.content : <RichText text={m.content} />}
                {m.streaming && m.content && <span className="ml-0.5 inline-block h-3 w-1.5 animate-pulse bg-brand align-middle" aria-hidden />}
                {m.meta && !m.streaming && (
                  <div className="mt-3 space-y-2 border-t border-card-line pt-2">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge tone={m.meta.mode === "llm" ? "accent" : "neutral"}>{modeLabel(m.meta.mode)}</Badge>
                      {m.meta.used_result_context && <Badge tone="ok">Used your current result</Badge>}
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

          {sending && !(messages[messages.length - 1]?.role === "assistant" && messages[messages.length - 1]?.content) && (
            <div className="flex gap-3" role="status">
              <div className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-brand to-brand-deep"><Bot className="h-4 w-4 text-canvas" aria-hidden /></div>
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
            {analysis && (
              <button onClick={() => void send(RESULT_QUESTION, true)}
                className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-brand bg-brand-soft px-3 py-1 text-xs font-semibold text-brand-deep">
                <FileQuestion className="h-3.5 w-3.5" aria-hidden /> Ask about my result
              </button>
            )}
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
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 text-[11px] text-ink-faint sm:px-6">
          {analysis ? (
            <label className="inline-flex items-center gap-1.5">
              <input type="checkbox" checked={useResult} onChange={(e) => setUseResult(e.target.checked)} className="accent-brand" />
              Share my current result with the assistant (sent with each question, not stored)
            </label>
          ) : <span>No result yet: run a prediction to ask about it.</span>}
          <span>{input.length}/{MAX_LEN}</span>
        </div>
      </section>
    </div>
  );
}
