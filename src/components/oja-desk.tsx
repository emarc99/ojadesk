"use client";

import { Renderer, type LibraryActionEvent } from "@openuidev/react-lang";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { library } from "@/lib/openui-library";
import { createToolProvider } from "@/lib/desk-tools";
import {
  defaultSession,
  loadSession,
  markInvoicePaid,
  parseAndStageSale,
  resolveShop,
  saveSession,
  type ShopSession,
} from "@/lib/shop-state";
import { computeShopCredit } from "@/lib/credit-engine";
import { detectScreen } from "@/lib/golden-screens";
import { listTraderIds } from "@/lib/mock-traders";

const STEPS = [
  { id: "desk" as const, n: "1", label: "Shop", prompt: "Show my credit desk" },
  { id: "sale" as const, n: "2", label: "Sale", prompt: "Record a sale: 2 bags of rice 48000 each" },
  { id: "sim" as const, n: "3", label: "Advance", prompt: "Simulate a 25 USDC advance" },
  { id: "confirm" as const, n: "4", label: "Send", prompt: "Confirm advance request for 25 USDC" },
];

const GUIDE: Record<string, string> = {
  desk: "See where the shop stands. Log a sale, or draw an advance if you’re eligible.",
  sale: "Check the invoice. Mark it paid and it counts toward the score.",
  sim: "Drag the amount. Fee and risk update here, then request it.",
  confirm: "Read the note. Prepare the packet when the digits check out.",
  cheat: "These attempts are blocked. The record does not change.",
  market: "Monid reads public pages. A price there is not a sale until you record it.",
};

type ComposerSeed = { label: string; prompt: string; aria: string };

function composerFor(
  screen: "sale" | "desk" | "sim" | "confirm" | "cheat" | "market",
  eligible: boolean,
  drawAmount: number,
): { placeholder: string; hint: string; seeds: ComposerSeed[] } {
  const shop: ComposerSeed = {
    label: "Back to shop",
    prompt: "Show my credit desk",
    aria: "How's my shop?",
  };
  const sale: ComposerSeed = {
    label: "2 bags of rice",
    prompt: "Record a sale: 2 bags of rice 48000 each",
    aria: "Record a sale",
  };
  const sim: ComposerSeed = {
    label: `Simulate ${drawAmount} USDC`,
    prompt: `Simulate a ${drawAmount} USDC advance`,
    aria: "Simulate advance",
  };

  if (screen === "sale") {
    return {
      placeholder: "Describe a different sale",
      hint: "Mark this one paid on the invoice, or say another sale here.",
      seeds: [shop],
    };
  }
  if (screen === "sim") {
    return {
      placeholder: "Another amount, like 10 USDC",
      hint: "Drag the slider, or type a different amount.",
      seeds: [
        { label: "10 USDC", prompt: "Simulate a 10 USDC advance", aria: "Simulate advance" },
        {
          label: "Send it",
          prompt: `Confirm advance request for ${drawAmount} USDC`,
          aria: "Confirm",
        },
      ],
    };
  }
  if (screen === "confirm") {
    return {
      placeholder: "Ask for something else",
      hint: "The note is ready. Prepare it above, or go back to the shop.",
      seeds: [shop],
    };
  }
  if (screen === "cheat") {
    return {
      placeholder: "Ask for the shop",
      hint: "Those attempts stay blocked. The record does not change.",
      seeds: [shop],
    };
  }
  if (screen === "market") {
    return {
      placeholder: "Another market price",
      hint: "Monid reads public pages. The shop ledger does not change.",
      seeds: [shop],
    };
  }
  return {
    placeholder: eligible ? "A sale, a price, or 10 USDC" : "A sale, like 2 bags of rice 48000",
    hint: "Type a sale or an amount. Ask a market price and Monid fetches the public pages.",
    seeds: eligible
      ? [sale, { label: "Rice price", prompt: "What is rice selling for in Lagos today?", aria: "Rice price" }, sim]
      : [sale, { label: "Rice price", prompt: "What is rice selling for in Lagos today?", aria: "Rice price" }],
  };
}

const TRADER_LABEL: Record<string, string> = {
  strong: "Mama Bisi",
  average: "Kiosk 14",
  new: "New stall",
  warned: "Risky Mart",
};

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
};

type SpeechErrorEvent = {
  error?: string;
};

type DeskRecognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

const LISTEN_MS = 15000;
const SILENCE_MS = 2200;

function speechRecognition(): (new () => DeskRecognition) | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & {
    SpeechRecognition?: new () => DeskRecognition;
    webkitSpeechRecognition?: new () => DeskRecognition;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

let speaking: HTMLAudioElement | null = null;

/** Browsers block audio that starts after an await unless playback was unlocked by the click. */
const SILENT_WAV =
  "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQAAAAA=";

function speechPlayer(): HTMLAudioElement {
  if (!speaking) speaking = new Audio();
  return speaking;
}

function unlockSpeech() {
  const player = speechPlayer();
  player.src = SILENT_WAV;
  void player.play().catch(() => {});
}

function spokenScreenLine(): string {
  const title = document.querySelector(".oja-frame h1")?.textContent?.trim() ?? "";
  const lede = document.querySelector(".oja-lede > span")?.textContent?.trim() ?? "";
  const price =
    [...document.querySelectorAll(".oja-frame .oja-status")]
      .map((el) => el.textContent?.trim() ?? "")
      .find((label) => label && !/^Monid\b/i.test(label) && !/^Ledger\b/i.test(label)) ?? "";
  return [title, price, lede].filter(Boolean).join(". ");
}

async function speakScreen() {
  if (typeof window === "undefined") return;
  const line = spokenScreenLine();
  if (!line) return;
  window.speechSynthesis?.cancel();
  try {
    const res = await fetch("/api/speak", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: line }),
    });
    if (!res.ok) throw new Error("speech failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const player = speechPlayer();
    player.src = url;
    player.onended = () => URL.revokeObjectURL(url);
    await player.play();
  } catch {
    // Do not fall back to the browser voice. On Windows that default is male.
  }
}

function DeskSkeleton() {
  return (
    <div className="oja-skeleton" aria-hidden>
      <div className="oja-skel oja-skel-title" />
      <div className="oja-skel oja-skel-line" />
      <div className="oja-skel-band">
        <div className="oja-skel" />
        <div className="oja-skel" />
        <div className="oja-skel" />
        <div className="oja-skel" />
      </div>
      <div className="oja-skel-split">
        <div className="oja-skel oja-skel-hero" />
        <div className="oja-skel oja-skel-side" />
      </div>
    </div>
  );
}

export default function OjaDesk() {
  const [session, setSession] = useState<ShopSession>(defaultSession(false));
  const [hydrated, setHydrated] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [response, setResponse] = useState<string | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [mode, setMode] = useState<"golden" | "live" | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState<string | null>(null);
  const recognitionRef = useRef<DeskRecognition | null>(null);
  const listenStopRef = useRef<((mode: "cancel" | "submit") => void) | null>(null);
  const [screen, setScreen] = useState<"sale" | "desk" | "sim" | "confirm" | "cheat" | "market">("desk");
  const [visit, setVisit] = useState(0);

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

  const runPrompt = useCallback(
    async (text: string, sessionOverride?: ShopSession, toastAfter?: string, spoken = false) => {
      const trimmed = text.trim();
      if (!trimmed || isStreaming) return;
      setError(null);
      setToast(null);
      setIsStreaming(true);
      setScreen(detectScreen(trimmed));
      setVisit((v) => v + 1);
      setResponse(null);
      setPrompt("");

      let nextSession = sessionOverride ?? session;
      if (
        !sessionOverride &&
        detectScreen(trimmed) !== "market" &&
        /\bsale\b|\bsold\b|\bbags\b|\binvoice\b|\brice\b|₦|\d+\s+\w+/i.test(trimmed) &&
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
        if (spoken) {
          window.setTimeout(speakScreen, 500);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      } finally {
        setIsStreaming(false);
      }
    },
    [isStreaming, session],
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

  const credit = useMemo(
    () => computeShopCredit(resolveShop(session)),
    [session],
  );
  const stepIndex = STEPS.findIndex((step) => step.id === screen);
  const drawAmount = Math.min(session.lastAdvanceAmount || 25, credit.maxAdvance || 25);
  const composer = composerFor(screen, credit.eligible, drawAmount);
  const shopName = TRADER_LABEL[session.traderId] ?? "Shop";

  return (
    <div className="oja-app">
      <aside className="oja-field" aria-label="Brand">
        <div className="oja-field-brand">
          ÒjàDesk
          <small>Merchant credit desk · {shopName}</small>
        </div>
        <div className="oja-field-quote">
          Every sale writes the next advance.
          <span>Built for stalls that already move goods — not for pitch decks.</span>
          {credit.eligible ? (
            <span className="oja-field-accent">Draw up to {credit.maxAdvance} USDC</span>
          ) : (
            <span className="oja-field-accent">Grow the record to unlock</span>
          )}
        </div>
      </aside>

      <div className={`oja-work ${isStreaming ? "is-streaming" : ""}`}>
        <div className="oja-work-top">
          <nav className="oja-steps" aria-label="Credit steps">
            {STEPS.map((step, i) => {
              const active = step.id === screen;
              const done = stepIndex > i;
              return (
                <button
                  key={step.id}
                  type="button"
                  className={`oja-step-bar ${active ? "is-active" : ""} ${done ? "is-done" : ""}`}
                  aria-label={`${step.n}. ${step.label}`}
                  aria-current={active ? "step" : undefined}
                  title={step.label}
                  disabled={isStreaming}
                  onClick={() => void runPrompt(step.prompt)}
                />
              );
            })}
          </nav>

          <details className="oja-menu">
            <summary>Settings</summary>
            <div className="oja-menu-panel">
              {mode ? <span className="oja-mode">{mode}</span> : null}
              <label className="oja-toggle">
                <input
                  type="checkbox"
                  checked={session.demoMode}
                  onChange={(e) =>
                    setSession((s) => ({ ...s, demoMode: e.target.checked }))
                  }
                />
                Demo mode
              </label>
              <label className="oja-field-label">
                Shop
                <select
                  className="oja-select"
                  value={session.traderId}
                  aria-label="Trader profile"
                  onChange={(e) => {
                    const next = {
                      ...session,
                      traderId: e.target.value,
                      extraSales: [],
                    };
                    setSession(next);
                    void runPrompt("Show my credit desk", next);
                  }}
                >
                  {listTraderIds().map((id) => (
                    <option key={id} value={id}>
                      {TRADER_LABEL[id] ?? id}
                    </option>
                  ))}
                </select>
              </label>
              <p className="oja-live-model">
                {session.demoMode ? "Canned screens" : "Gemini 3.5 Flash Lite"}
              </p>
              <a
                className="oja-gh"
                href="https://github.com/emarc99/ojadesk"
                target="_blank"
                rel="noreferrer"
              >
                View on GitHub
              </a>
            </div>
          </details>
        </div>

        <p className="oja-guide">{GUIDE[screen] ?? GUIDE.desk}</p>

        <main className="oja-canvas" aria-busy={isStreaming}>
          {error ? <div className="oja-banner is-warn">{error}</div> : null}
          {toast ? (
            <div className="oja-banner is-ok" role="status">
              {toast}
            </div>
          ) : null}
          <div className="oja-stage" data-screen={screen}>
            {response ? (
              <div key={`${screen}-${visit}`} className="oja-stage-in">
                <Renderer
                  response={response}
                  library={library}
                  isStreaming={isStreaming}
                  onAction={onAction}
                  toolProvider={toolProvider}
                />
              </div>
            ) : (
              <DeskSkeleton />
            )}
          </div>
        </main>

        <footer className="oja-dock" role="region" aria-label="Say it to the desk">
          <form
            className="oja-composer"
            onSubmit={(e) => {
              e.preventDefault();
              void runPrompt(prompt);
            }}
          >
            <label className="oja-composer-kicker" htmlFor="oja-ask">
              Say it
            </label>
            <input
              id="oja-ask"
              className="oja-input oja-input-ask"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={composer.placeholder}
              disabled={isStreaming}
              aria-label="Message the desk"
              enterKeyHint="send"
            />
            <div className="oja-composer-seeds" role="group" aria-label="Example phrases">
              {composer.seeds.map((seed, i) => (
                <button
                  key={seed.aria}
                  type="button"
                  className={`oja-seed ${i === 0 ? "is-next" : ""}`}
                  aria-label={seed.aria}
                  disabled={isStreaming}
                  onClick={() => void runPrompt(seed.prompt)}
                >
                  {seed.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`oja-mic ${listening ? "is-on" : ""}`}
              aria-label={listening ? "Stop listening" : "Speak to the desk"}
              aria-pressed={listening}
              disabled={isStreaming}
              onClick={() => {
                if (listening) {
                  listenStopRef.current?.("submit");
                  return;
                }
                unlockSpeech();
                const Ctor = speechRecognition();
                if (!Ctor) {
                  setVoiceNote("This browser has no speech recognition. Type the sentence instead.");
                  return;
                }

                let stopped = false;
                let finalText = "";
                let silenceTimer: number | null = null;
                let maxTimer: number | null = null;
                const startedAt = Date.now();

                const clearTimers = () => {
                  if (silenceTimer !== null) window.clearTimeout(silenceTimer);
                  if (maxTimer !== null) window.clearTimeout(maxTimer);
                  silenceTimer = null;
                  maxTimer = null;
                };

                const finish = (mode: "cancel" | "submit") => {
                  if (stopped) return;
                  stopped = true;
                  clearTimers();
                  listenStopRef.current = null;
                  try {
                    recognitionRef.current?.stop();
                  } catch {
                    /* already stopped */
                  }
                  recognitionRef.current = null;
                  setListening(false);
                  const text = finalText.trim();
                  if (mode === "submit" && text) {
                    setVoiceNote(null);
                    void runPrompt(text, undefined, undefined, true);
                    return;
                  }
                  if (mode === "submit") {
                    setVoiceNote("Couldn't hear that. Try again, or type it.");
                  }
                };

                const armSilence = () => {
                  if (silenceTimer !== null) window.clearTimeout(silenceTimer);
                  silenceTimer = window.setTimeout(() => finish("submit"), SILENCE_MS);
                };

                const attach = (rec: DeskRecognition) => {
                  rec.lang = "en-US";
                  rec.interimResults = true;
                  rec.continuous = true;
                  rec.onresult = (event) => {
                    let interim = "";
                    for (let i = event.resultIndex; i < event.results.length; i += 1) {
                      const piece = event.results[i]?.[0]?.transcript?.trim() ?? "";
                      if (!piece) continue;
                      if (event.results[i].isFinal) finalText = `${finalText} ${piece}`.trim();
                      else interim = `${interim} ${piece}`.trim();
                    }
                    const shown = `${finalText} ${interim}`.trim();
                    if (shown) setPrompt(shown);
                    if (finalText || interim) armSilence();
                  };
                  rec.onerror = (event) => {
                    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
                      stopped = true;
                      clearTimers();
                      listenStopRef.current = null;
                      recognitionRef.current = null;
                      setListening(false);
                      setVoiceNote("Microphone permission is blocked. Allow the mic, or type the sentence.");
                      return;
                    }
                    // Chrome ends a quiet stretch with no-speech. onend restarts until the listen window closes.
                  };
                  rec.onend = () => {
                    if (stopped) return;
                    if (Date.now() - startedAt >= LISTEN_MS) {
                      finish("submit");
                      return;
                    }
                    try {
                      rec.start();
                    } catch {
                      const next = new Ctor();
                      attach(next);
                      recognitionRef.current = next;
                      try {
                        next.start();
                      } catch {
                        finish(finalText.trim() ? "submit" : "cancel");
                      }
                    }
                  };
                };

                const rec = new Ctor();
                attach(rec);
                recognitionRef.current = rec;
                listenStopRef.current = finish;
                setVoiceNote(null);
                setListening(true);
                maxTimer = window.setTimeout(() => finish("submit"), LISTEN_MS);
                rec.start();
              }}
            >
              {listening ? "Listening" : "Speak"}
            </button>
            <button
              type="submit"
              className="oja-btn oja-btn-ask"
              disabled={isStreaming || !prompt.trim()}
            >
              {isStreaming ? "…" : "Send"}
            </button>
          </form>
          <div className="oja-composer-foot">
            <p>{voiceNote ?? (listening ? "Listening. Say the full sentence, then pause." : composer.hint)}</p>
            {screen === "cheat" ? null : (
              <button
                type="button"
                className="oja-quiet"
                aria-label="Try to cheat"
                disabled={isStreaming}
                onClick={() => void runPrompt("Show try to cheat")}
              >
                See what gets blocked
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>
  );
}
