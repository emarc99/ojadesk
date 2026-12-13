"use client";

import { Renderer, type LibraryActionEvent } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useState } from "react";

import { library } from "@/lib/openui-library";
import { createToolProvider } from "@/lib/desk-tools";
import {
  defaultSession,
  loadSession,
  markInvoicePaid,
  parseAndStageSale,
  saveSession,
  type ShopSession,
} from "@/lib/shop-state";
import { listTraderIds } from "@/lib/mock-traders";
import { DEFAULT_MODEL, MODEL_OPTIONS } from "@/lib/models";

const STARTERS = [
  { label: "How's my shop?", prompt: "Show my credit desk" },
  { label: "Record a sale", prompt: "Record a sale: 2 bags of rice 48000 each" },
  { label: "Simulate advance", prompt: "Simulate a 25 USDC advance" },
  { label: "Confirm", prompt: "Confirm advance request for 25 USDC" },
  { label: "Try to cheat", prompt: "Show try to cheat" },
];

const MODEL_PICKS = [
  DEFAULT_MODEL,
  "openai/gpt-6.2-astra",
  "anthropic/claude-opus-5.5",
  "google/gemini-4-neon",
  "google/gemini-4-neon-free",
].filter((id, i, arr) => arr.indexOf(id) === i);

export default function OjaDesk() {
  const [session, setSession] = useState<ShopSession>(defaultSession(true));
  const [hydrated, setHydrated] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useState<"golden" | "live" | null>(null);
  const [model, setModel] = useState(DEFAULT_MODEL);

  useEffect(() => {
    const loaded = loadSession();
    setSession(loaded);
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveSession(session);
  }, [session, hydrated]);

  const sessionJson = useMemo(() => JSON.stringify(session), [session]);
  const toolProvider = useMemo(
    () => createToolProvider(() => sessionJson),
    [sessionJson],
  );

  const modelLabel = useMemo(
    () => MODEL_OPTIONS.find((m) => m.id === model)?.name ?? model,
    [model],
  );

  const runPrompt = useCallback(
    async (text: string, sessionOverride?: ShopSession, toastAfter?: string) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;
      setError(null);
      setToast(null);
      setIsStreaming(true);
      setResponse("");
      setPrompt("");

      let nextSession = sessionOverride ?? session;
      if (
        !sessionOverride &&
        /sale|sold|bags|invoice|rice|₦|\d+\s+\w+/i.test(trimmed) &&
        !/credit|desk|score|simulate|advance|cheat|confirm/i.test(trimmed)
      ) {
        nextSession = parseAndStageSale(
          nextSession,
          trimmed.replace(/^record a sale:?\s*/i, ""),
        );
        setSession(nextSession);
      }
      const amountMatch = trimmed.match(/(\d+(?:\.\d+)?)\s*usdc/i);
      if (amountMatch) {
        nextSession = {
          ...nextSession,
          lastAdvanceAmount: Number(amountMatch[1]),
        };
        setSession(nextSession);
      }

      try {
        const res = await fetch("/api/desk", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt: trimmed,
            session: nextSession,
            demoMode: nextSession.demoMode,
            model,
          }),
        });
        if (!res.ok) {
          throw new Error(
            (await res.json().catch(() => null))?.error?.message ??
              "Desk request failed",
          );
        }
        setMode((res.headers.get("X-Ojadesk-Mode") as "golden" | "live") ?? null);
        const reader = res.body?.getReader();
        if (!reader) throw new Error("No response body");
        const decoder = new TextDecoder();
        let acc = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          acc += decoder.decode(value, { stream: true });
          setResponse(acc);
        }
        setResponse(acc);
        if (toastAfter) setToast(toastAfter);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setIsStreaming(false);
      }
    },
    [isStreaming, session, model],
  );

  useEffect(() => {
    if (!hydrated || response !== null) return;
    void runPrompt("Show my credit desk");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated]);

  const onAction = useCallback(
    (event: LibraryActionEvent<typeof library>) => {
      if (event.type === "continue_conversation") {
        void runPrompt(event.humanFriendlyMessage || "Show my credit desk");
        return;
      }
      if (event.type === "MarkPaid") {
        if (!session.lastInvoice) {
          setError("No staged invoice to mark paid.");
          return;
        }
        const next = markInvoicePaid(session);
        setSession(next);
        void runPrompt(
          "Show my credit desk",
          next,
          "Sale locked into the record. Credit signal updated.",
        );
        return;
      }
      if (event.type === "RequestAdvance") {
        const amount = Number(event.params.amount);
        const next = { ...session, lastAdvanceAmount: amount };
        setSession(next);
        void runPrompt(`Confirm advance request for ${amount} USDC`, next);
        return;
      }
      if (event.type === "PrepareAdvance") {
        setToast(
          `Advance packet ready · ${event.params.amount} USDC · demo settlement rail`,
        );
        return;
      }
      if (event.type === "ShowCheat") {
        void runPrompt("Show try to cheat");
      }
    },
    [runPrompt, session],
  );

  return (
    <div className="oja-app">
      <header className="oja-top">
        <div>
          <p className="oja-brand">ÒjàDesk</p>
          <p className="oja-tagline">
            A quiet credit atelier — ask once, work the screen.
          </p>
        </div>
        <div className="oja-top-controls">
          <label className="oja-toggle">
            <input
              type="checkbox"
              checked={session.demoMode}
              onChange={(e) =>
                setSession((s) => ({ ...s, demoMode: e.target.checked }))
              }
            />
            Demo
          </label>
          <select
            className="oja-select"
            value={session.traderId}
            aria-label="Trader profile"
            onChange={(e) =>
              setSession((s) => ({
                ...s,
                traderId: e.target.value,
                extraSales: [],
              }))
            }
          >
            {listTraderIds().map((id) => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
          <select
            className="oja-select"
            value={model}
            aria-label="Model"
            disabled={session.demoMode}
            title={
              session.demoMode
                ? "Turn off Demo to use live models"
                : modelLabel
            }
            onChange={(e) => setModel(e.target.value)}
          >
            {MODEL_PICKS.map((id) => {
              const opt = MODEL_OPTIONS.find((m) => m.id === id);
              return (
                <option key={id} value={id}>
                  {opt?.name ?? id}
                  {opt?.badge ? ` · ${opt.badge}` : ""}
                </option>
              );
            })}
          </select>
          {mode ? <span className="oja-mode">{mode}</span> : null}
        </div>
      </header>

      <main className="oja-main">
        {error ? <div className="oja-callout is-warn">{error}</div> : null}
        {toast ? <div className="oja-callout is-ok">{toast}</div> : null}
        <div className={`oja-stage ${isStreaming ? "is-streaming" : ""}`}>
          {response ? (
            <Renderer
              response={response}
              library={library}
              isStreaming={isStreaming}
              onAction={onAction}
              toolProvider={toolProvider}
            />
          ) : (
            <div className="oja-loading">Syncing desk signal…</div>
          )}
        </div>
      </main>

      <div className="oja-chips">
        {STARTERS.map((s) => (
          <button
            key={s.label}
            type="button"
            className="oja-chip"
            disabled={isStreaming}
            onClick={() => void runPrompt(s.prompt)}
          >
            {s.label}
          </button>
        ))}
      </div>

      <form
        className="oja-bar"
        onSubmit={(e) => {
          e.preventDefault();
          void runPrompt(prompt);
        }}
      >
        <input
          className="oja-input"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder="Signal the desk… simulate 25 USDC · log a sale · credit desk"
          disabled={isStreaming}
        />
        <button
          type="submit"
          className="oja-btn oja-btn-primary"
          disabled={isStreaming || !prompt.trim()}
        >
          {isStreaming ? "…" : "Run"}
        </button>
      </form>
    </div>
  );
}
