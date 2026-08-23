"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Send, Square, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { MarkdownText } from "@/components/dashboard/markdown-text";
import { cn } from "@/lib/utils";
import type { AgentStatus, Task } from "@/lib/types";

// Fed as the task title on every autonomous-mode round — the model decides
// the concrete action itself (which tool, which API, whether to pay) rather
// than a hardcoded script, so the loop stays "intelligent" instead of
// mechanically repeating a fixed prompt. Every tool call still goes through
// the same policy engine / guardrails as a human-typed message.
const AUTONOMOUS_PROMPT =
  "Autonomous mode: decide on your own the single most useful next action within your budget and policy — " +
  "check your balance, discover and pay for a worthwhile x402 API, make a payment if warranted, or check " +
  "the Binance Testnet market and trade if it looks worthwhile. If you don't have this user's trading " +
  "preferences saved yet and are about to trade, ask for them first instead of acting. Take one concrete " +
  "action (or ask your question) using your tools, then briefly explain what you did and why.";

const AUTONOMOUS_ROUND_DELAY_MS = 4000;

interface StreamingTask {
  id: string;
  title: string;
  text: string;
  toolCalls: string[];
  done: boolean;
  error?: string;
}

interface AutonomousRound {
  id: string;
  index: number;
  toolCalls: string[];
  text: string;
  done: boolean;
  error?: string;
}

function Bubble({
  align,
  children,
  tone = "default",
}: {
  align: "start" | "end";
  children: React.ReactNode;
  tone?: "default" | "destructive";
}) {
  const isUser = align === "end";
  return (
    <div className={cn("flex items-end gap-2", isUser ? "justify-end" : "justify-start")}>
      {!isUser && (
        <span className="mb-0.5 flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-primary/15">
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative mascot icon, no need for next/image optimization */}
          <img src="/frames/frame1.png" alt="" className="size-full object-contain p-0.5" draggable={false} />
        </span>
      )}
      <div
        className={cn(
          "max-w-[80%] min-w-0 overflow-hidden rounded-2xl px-4 py-2 text-sm break-words whitespace-pre-wrap shadow-sm",
          isUser
            ? "rounded-br-sm bg-primary text-primary-foreground"
            : cn("rounded-bl-sm", tone === "destructive" ? "bg-destructive/10 text-destructive" : "bg-card")
        )}
      >
        {children}
      </div>
      {isUser && (
        <span className="mb-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <User className="size-3.5" />
        </span>
      )}
    </div>
  );
}

function ToolChips({ tools }: { tools: string[] }) {
  if (tools.length === 0) return null;
  return (
    <div className="mb-1.5 flex flex-wrap gap-1">
      {tools.map((tool, index) => (
        <span
          key={`${tool}-${index}`}
          className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium tracking-wide text-primary uppercase"
        >
          {tool.replace(/_/g, " ")}
        </span>
      ))}
    </div>
  );
}

function TaskExchange({ task, agentStatus }: { task: Task; agentStatus: AgentStatus }) {
  const isActive = task.status === "PENDING" || task.status === "RUNNING";
  const awaitingApproval = isActive && agentStatus === "AWAITING_APPROVAL";

  return (
    <div className="flex flex-col gap-2">
      <Bubble align="end">{task.title}</Bubble>
      <Bubble align="start" tone={task.status === "FAILED" ? "destructive" : "default"}>
        {awaitingApproval ? (
          "Necesito tu aprobación para continuar — revisá la pestaña Approvals."
        ) : isActive ? (
          <span className="flex items-center gap-2 text-muted-foreground">
            <span className="size-2 animate-pulse rounded-full bg-primary" />
            Trabajando…
          </span>
        ) : (
          <MarkdownText text={task.result ?? (task.status === "COMPLETED" ? "Listo." : "Sin resultado.")} />
        )}
      </Bubble>
    </div>
  );
}

function StreamingExchange({ task }: { task: StreamingTask }) {
  return (
    <div className="flex flex-col gap-2">
      <Bubble align="end">{task.title}</Bubble>
      <Bubble align="start" tone={task.error ? "destructive" : "default"}>
        <ToolChips tools={task.toolCalls} />
        {task.error ? (
          task.error
        ) : task.text ? (
          <div>
            <MarkdownText text={task.text} />
            {!task.done && (
              <span className="ml-0.5 inline-block h-3.5 w-[2px] animate-pulse bg-current align-text-bottom" />
            )}
          </div>
        ) : (
          <span className="flex items-center gap-2 text-muted-foreground">
            <span className="size-2 animate-pulse rounded-full bg-primary" />
            Pensando…
          </span>
        )}
      </Bubble>
    </div>
  );
}

function AutonomousRoundRow({ round }: { round: AutonomousRound }) {
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border bg-card p-3 text-sm">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground">Ronda #{round.index}</span>
        {!round.done ? (
          <span className="flex items-center gap-1.5 text-xs text-primary">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" />
            En curso
          </span>
        ) : round.error ? (
          <span className="text-xs text-destructive">Error</span>
        ) : (
          <span className="text-xs text-emerald-600">Listo</span>
        )}
      </div>
      <ToolChips tools={round.toolCalls} />
      <div className={cn("break-words", round.error && "text-destructive")}>
        {round.error ? round.error : round.text ? <MarkdownText text={round.text} /> : !round.done ? "Pensando…" : ""}
      </div>
    </div>
  );
}

const SPRITE_FRAME_INTERVAL_MS = 180;

function SpriteAnimation({ frames }: { frames: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (frames.length <= 1) return;
    const id = setInterval(() => setIndex((prev) => (prev + 1) % frames.length), SPRITE_FRAME_INTERVAL_MS);
    return () => clearInterval(id);
  }, [frames.length]);

  if (frames.length === 0) return null;

  return (
    <div className="flex size-20 shrink-0 items-center justify-center rounded-2xl bg-primary/10">
      {/* eslint-disable-next-line @next/next/no-img-element -- frame count/size is dynamic (public/frames), unknown at build time */}
      <img src={frames[index]} alt="" className="size-16 object-contain" draggable={false} />
    </div>
  );
}

function AutonomousOverlay({
  log,
  frames,
  onStop,
  awaitingInput,
  replyPending,
  onReply,
}: {
  log: AutonomousRound[];
  frames: string[];
  onStop: () => void;
  awaitingInput: boolean;
  replyPending: boolean;
  onReply: (text: string) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyRef = useRef<HTMLTextAreaElement>(null);
  const replyFormRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [log, awaitingInput]);

  useEffect(() => {
    if (awaitingInput) replyRef.current?.focus();
  }, [awaitingInput]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden p-4">
      <div className="flex shrink-0 items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <SpriteAnimation frames={frames} />
          <div className="flex items-center gap-2 text-sm font-medium text-primary">
            {frames.length === 0 && (
              <span className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            )}
            {awaitingInput ? "Esperando tu respuesta…" : "Ejecutando tareas de forma autónoma…"}
          </div>
        </div>
        <Button type="button" size="sm" variant="destructive" onClick={onStop} className="shrink-0 gap-1.5">
          <Square className="size-3.5" />
          Detener
        </Button>
      </div>
      <div ref={scrollRef} className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
        {log.length === 0 && <p className="text-sm text-muted-foreground">Iniciando…</p>}
        {log.map((round) => (
          <AutonomousRoundRow key={round.id} round={round} />
        ))}
      </div>
      {awaitingInput && (
        <form
          ref={replyFormRef}
          className="flex shrink-0 items-end gap-2 rounded-lg border border-primary/30 bg-primary/5 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            const value = replyRef.current?.value.trim();
            if (!value || replyPending) return;
            replyRef.current!.value = "";
            onReply(value);
          }}
        >
          <Textarea
            ref={replyRef}
            placeholder="Respondele a KAI…"
            required
            maxLength={500}
            disabled={replyPending}
            rows={1}
            className="min-h-0 max-h-32 min-w-0 flex-1 resize-none rounded-full px-4 py-2"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                replyFormRef.current?.requestSubmit();
              }
            }}
          />
          <Button type="submit" size="icon" disabled={replyPending} className="size-9 shrink-0 rounded-full">
            <Send className="size-4" />
          </Button>
        </form>
      )}
    </div>
  );
}

export function AgentChat({
  agentId,
  tasks,
  agentStatus,
  frames = [],
}: {
  agentId: string;
  tasks: Task[];
  agentStatus: AgentStatus;
  frames?: string[];
}) {
  const router = useRouter();
  const [streaming, setStreaming] = useState<StreamingTask[]>([]);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [autonomous, setAutonomous] = useState(false);
  const [autonomousLog, setAutonomousLog] = useState<AutonomousRound[]>([]);
  const [awaitingAutonomousInput, setAwaitingAutonomousInput] = useState(false);
  const [autonomousReplyPending, setAutonomousReplyPending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const autonomousRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const roundCounterRef = useRef(0);
  const autonomousSessionIdRef = useRef<string | null>(null);

  const serverTaskIds = new Set(tasks.map((task) => task.id));
  const streamingById = new Map(streaming.map((task) => [task.id, task]));

  // While a task is actively streaming, the background AutoRefresh poll can
  // still pick up its (not-yet-finished) row from the DB — hide that
  // server-rendered copy so only the live local bubble shows. Once the
  // stream finishes, flip: drop the local bubble and show the DB copy
  // (which by then has the same final result), so exactly one bubble ever
  // renders per task id — otherwise both lists render the same key at once.
  const ordered = [...tasks]
    .reverse()
    .slice(-10)
    .filter((task) => {
      const local = streamingById.get(task.id);
      return !local || local.done;
    });
  const visibleStreaming = streaming.filter((task) => !(task.done && serverTaskIds.has(task.id)));

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [ordered.length, streaming]);

  useEffect(() => {
    return () => {
      autonomousRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  async function submit(title: string) {
    setFormError(null);
    setPending(true);
    const tempId = `pending-${Date.now()}`;
    setStreaming((prev) => [...prev, { id: tempId, title, text: "", toolCalls: [], done: false }]);
    let realId = tempId;

    try {
      const response = await fetch("/api/agent/task/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, title }),
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "No se pudo iniciar la tarea.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as Record<string, unknown>;

          if (event.type === "task_created" && typeof event.taskId === "string") {
            realId = event.taskId;
            setStreaming((prev) => prev.map((task) => (task.id === tempId ? { ...task, id: realId } : task)));
          } else if (event.type === "text" && typeof event.text === "string") {
            const delta = event.text;
            setStreaming((prev) =>
              prev.map((task) => (task.id === realId ? { ...task, text: task.text + delta } : task))
            );
          } else if (event.type === "tool_call_start" && typeof event.name === "string") {
            const name = event.name;
            setStreaming((prev) =>
              prev.map((task) => (task.id === realId ? { ...task, toolCalls: [...task.toolCalls, name] } : task))
            );
          } else if (event.type === "done") {
            const reason = typeof event.reason === "string" ? event.reason : undefined;
            setStreaming((prev) =>
              prev.map((task) =>
                task.id === realId ? { ...task, done: true, error: event.outcome === "FAILED" ? reason : undefined } : task
              )
            );
          }
        }
      }

      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStreaming((prev) => prev.map((task) => (task.id === realId ? { ...task, done: true, error: message } : task)));
      setFormError(message);
    } finally {
      setPending(false);
    }
  }

  /**
   * Runs one autonomous round with the given title (either the fixed
   * AUTONOMOUS_PROMPT, or the user's typed reply once they answer a
   * question). Returns AWAITING_INPUT when the model's reply contained no
   * tool calls — a strong signal it asked a question instead of acting
   * (e.g. the trading-preferences onboarding questionnaire) — so the loop
   * knows to pause instead of immediately firing the next generic round.
   */
  async function runAutonomousRound(title: string): Promise<"CONTINUE" | "STOP" | "AWAITING_INPUT"> {
    roundCounterRef.current += 1;
    const roundId = `auto-${Date.now()}-${roundCounterRef.current}`;
    const index = roundCounterRef.current;
    setAutonomousLog((prev) => [...prev, { id: roundId, index, toolCalls: [], text: "", done: false }]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const response = await fetch("/api/agent/task/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentId, title, sessionId: autonomousSessionIdRef.current }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const payload = (await response.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "No se pudo iniciar la ronda autónoma.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let outcome: string | undefined;
      let toolCallCount = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line) as Record<string, unknown>;

          if (event.type === "text" && typeof event.text === "string") {
            const delta = event.text;
            setAutonomousLog((prev) => prev.map((r) => (r.id === roundId ? { ...r, text: r.text + delta } : r)));
          } else if (event.type === "tool_call_start" && typeof event.name === "string") {
            const name = event.name;
            toolCallCount += 1;
            setAutonomousLog((prev) =>
              prev.map((r) => (r.id === roundId ? { ...r, toolCalls: [...r.toolCalls, name] } : r))
            );
          } else if (event.type === "done") {
            outcome = typeof event.outcome === "string" ? event.outcome : undefined;
            const reason = typeof event.reason === "string" ? event.reason : undefined;
            setAutonomousLog((prev) =>
              prev.map((r) =>
                r.id === roundId
                  ? { ...r, done: true, error: outcome === "FAILED" || outcome === "STOPPED" ? reason : undefined }
                  : r
              )
            );
          }
        }
      }

      router.refresh();
      if (outcome === "AWAITING_APPROVAL") {
        toast.info("Modo autónomo pausado: se necesita tu aprobación.");
        return "STOP";
      }
      if (outcome === "FAILED") {
        toast.error("Modo autónomo detenido: la última ronda falló.");
        return "STOP";
      }
      if (outcome === "STOPPED") {
        return "STOP";
      }
      if (toolCallCount === 0) return "AWAITING_INPUT";
      return "CONTINUE";
    } catch (err) {
      if (controller.signal.aborted) return "STOP";
      const message = err instanceof Error ? err.message : String(err);
      setAutonomousLog((prev) => prev.map((r) => (r.id === roundId ? { ...r, done: true, error: message } : r)));
      toast.error("Modo autónomo detenido por un error.");
      return "STOP";
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  async function runAutonomousLoop() {
    while (autonomousRef.current) {
      const result = await runAutonomousRound(AUTONOMOUS_PROMPT);
      if (result === "STOP") {
        autonomousRef.current = false;
        setAutonomous(false);
        break;
      }
      if (result === "AWAITING_INPUT") {
        setAwaitingAutonomousInput(true);
        break;
      }
      if (!autonomousRef.current) break;
      await new Promise((resolve) => setTimeout(resolve, AUTONOMOUS_ROUND_DELAY_MS));
    }
  }

  /** Sends the user's typed answer (while paused) as this same round's next message, then resumes. */
  async function handleAutonomousReply(text: string) {
    setAwaitingAutonomousInput(false);
    setAutonomousReplyPending(true);
    try {
      const result = await runAutonomousRound(text);
      if (result === "STOP") {
        autonomousRef.current = false;
        setAutonomous(false);
        return;
      }
      if (result === "AWAITING_INPUT") {
        setAwaitingAutonomousInput(true);
        return;
      }
      if (autonomousRef.current) {
        await new Promise((resolve) => setTimeout(resolve, AUTONOMOUS_ROUND_DELAY_MS));
        void runAutonomousLoop();
      }
    } finally {
      setAutonomousReplyPending(false);
    }
  }

  async function stopAutonomousMode() {
    const sessionId = autonomousSessionIdRef.current;
    setAutonomous(false);
    autonomousRef.current = false;
    setAwaitingAutonomousInput(false);
    setAutonomousReplyPending(false);

    if (sessionId) {
      try {
        await fetch("/api/agent/task/stop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId }),
        });
      } catch {
        toast.error("No se pudo confirmar la detención en el servidor.");
      }
    }

    abortRef.current?.abort();
    abortRef.current = null;
    autonomousSessionIdRef.current = null;
    router.refresh();
  }

  function handleToggleAutonomous(checked: boolean) {
    setAutonomous(checked);
    autonomousRef.current = checked;
    if (checked) {
      setAutonomousLog([]);
      setAwaitingAutonomousInput(false);
      roundCounterRef.current = 0;
      autonomousSessionIdRef.current = crypto.randomUUID();
      void runAutonomousLoop();
    } else {
      void stopAutonomousMode();
    }
  }

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className="flex shrink-0 items-center justify-between border-b px-4 py-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative mascot icon */}
          <img src="/frames/frame1.png" alt="" className="size-5 object-contain" draggable={false} />
          KAI
        </span>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Modo autónomo
          <Switch checked={autonomous} onCheckedChange={handleToggleAutonomous} />
        </label>
      </div>

      {autonomous ? (
        <AutonomousOverlay
          log={autonomousLog}
          frames={frames}
          onStop={() => void stopAutonomousMode()}
          awaitingInput={awaitingAutonomousInput}
          replyPending={autonomousReplyPending}
          onReply={(text) => void handleAutonomousReply(text)}
        />
      ) : (
        <>
          <div ref={scrollRef} className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {ordered.length === 0 && visibleStreaming.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-muted-foreground">
                {/* eslint-disable-next-line @next/next/no-img-element -- fixed decorative mascot icon */}
                <img src="/frames/frame1.png" alt="" className="size-12 object-contain opacity-60" draggable={false} />
                <p className="text-sm">Escribile una tarea al agente para empezar.</p>
              </div>
            )}
            {ordered.map((task) => (
              <TaskExchange key={task.id} task={task} agentStatus={agentStatus} />
            ))}
            {visibleStreaming.map((task) => (
              <StreamingExchange key={task.id} task={task} />
            ))}
          </div>

          {formError && (
            <p className="shrink-0 border-t bg-destructive/10 px-4 py-2 text-xs text-destructive">{formError}</p>
          )}

          <form
            ref={formRef}
            className="flex shrink-0 items-end gap-2 border-t p-3 pt-2"
            onSubmit={(event) => {
              event.preventDefault();
              const value = textareaRef.current?.value.trim();
              if (!value || pending) return;
              textareaRef.current!.value = "";
              void submit(value);
            }}
          >
            <Textarea
              ref={textareaRef}
              placeholder="Pedile algo al agente…"
              required
              maxLength={500}
              disabled={pending}
              rows={1}
              className="min-h-0 max-h-32 min-w-0 flex-1 resize-none rounded-full px-4 py-2"
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  formRef.current?.requestSubmit();
                }
              }}
            />
            <Button type="submit" size="icon" disabled={pending} className="size-9 shrink-0 rounded-full">
              <Send className="size-4" />
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
