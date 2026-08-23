import { ChevronDown, CheckCircle2, Coins, KeyRound, ShieldCheck, Target, Wallet, XCircle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatChip } from "@/components/dashboard/stat-chip";
import { getAgentByOwner, getLlmSettings } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { getDailySpending, loadGuardrails } from "@/lib/guardrails";
import { listPositionWatches } from "@/lib/binance/position-watches";
import { GuardrailsForm } from "@/components/dashboard/guardrails-form";
import { TradingDefaultsForm } from "@/components/dashboard/trading-defaults-form";
import { LlmSettingsForm } from "@/components/dashboard/llm-settings-form";

export const dynamic = "force-dynamic";

const VALID_TABS = ["guardrails", "trading", "llm"] as const;
type TabValue = (typeof VALID_TABS)[number];

const CLOSED_STATUS_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  CLOSED_STOP_LOSS: "destructive",
  CLOSED_TAKE_PROFIT: "secondary",
  CLOSED_MANUAL: "outline",
  CLOSED_ERROR: "destructive",
};

const CLOSED_STATUS_LABEL: Record<string, string> = {
  CLOSED_STOP_LOSS: "Stop-loss",
  CLOSED_TAKE_PROFIT: "Take-profit",
  CLOSED_MANUAL: "Cancelled",
  CLOSED_ERROR: "Error",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab } = await searchParams;
  const initialTab: TabValue = (VALID_TABS as readonly string[]).includes(tab ?? "")
    ? (tab as TabValue)
    : "guardrails";

  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const [guardrails, spending, llmSettings, watches] = await Promise.all([
    loadGuardrails(agent.id),
    getDailySpending(agent.id).catch(() => null),
    getLlmSettings(agent.id),
    listPositionWatches(agent.id).catch(() => []),
  ]);

  const openWatches = watches.filter((watch) => watch.status === "OPEN" || watch.status === "TRIGGERED_SELLING");
  const closedWatches = watches.filter((watch) => watch.status !== "OPEN" && watch.status !== "TRIGGERED_SELLING");
  const closedTakeProfit = closedWatches.filter((watch) => watch.status === "CLOSED_TAKE_PROFIT").length;
  const closedStopLoss = closedWatches.filter((watch) => watch.status === "CLOSED_STOP_LOSS").length;

  return (
    <div className="flex h-full flex-col gap-4">
      <h1 className="text-lg font-semibold tracking-tight">Settings</h1>

      <Tabs defaultValue={initialTab} orientation="vertical" className="min-h-0 flex-1 gap-4">
        <Card size="sm" className="h-full w-44 shrink-0">
          <CardContent className="h-full p-2">
            <TabsList variant="line" className="h-full w-full items-stretch gap-1">
              <TabsTrigger value="guardrails" className="justify-start gap-2 px-3 py-2">
                <ShieldCheck /> Guardrails
              </TabsTrigger>
              <TabsTrigger value="trading" className="justify-start gap-2 px-3 py-2">
                <Target /> Trading
                {openWatches.length > 0 && (
                  <Badge variant="default" className="ml-auto h-4 min-w-4 px-1">
                    {openWatches.length}
                  </Badge>
                )}
              </TabsTrigger>
              <TabsTrigger value="llm" className="justify-start gap-2 px-3 py-2">
                <KeyRound /> AI model
              </TabsTrigger>
            </TabsList>
          </CardContent>
        </Card>

        <TabsContent value="guardrails" className="h-full min-h-0">
          <Card size="sm" className="h-full">
            <CardContent className="flex h-full flex-col gap-5 overflow-y-auto">
              {!guardrails ? (
                <p className="text-sm text-muted-foreground">No guardrails found for this agent.</p>
              ) : (
                <>
                  <div>
                    <h2 className="text-base font-semibold">Payment guardrails</h2>
                    <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted-foreground">
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <Coins className="size-3.5" /> {guardrails.dailyLimit} USD₮ daily
                      </span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 text-foreground">
                        <Wallet className="size-3.5" />
                        {spending ? `${spending.remainingDisplay} USD₮ remaining today` : "unavailable"}
                      </span>
                      <span>·</span>
                      <span>every payment pauses for your approval, always</span>
                    </p>
                  </div>
                  <GuardrailsForm agentId={agent.id} guardrails={guardrails} />
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="trading" className="h-full min-h-0">
          <Card size="sm" className="h-full">
            <CardContent className="flex h-full flex-col gap-6 overflow-y-auto">
              <div>
                <h2 className="text-base font-semibold">Binance Testnet trading</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Stop-loss/take-profit watches run unattended and auto-sell the full position when a
                  threshold is crossed. No real funds — Testnet only.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <StatChip icon={Target} label="open" value={openWatches.length} tone="primary" />
                <StatChip icon={CheckCircle2} label="take-profit" value={closedTakeProfit} tone="emerald" />
                <StatChip icon={XCircle} label="stop-loss" value={closedStopLoss} tone="destructive" />
              </div>

              <div className="flex flex-col gap-2 border-t pt-5">
                <h3 className="text-sm font-medium">Defaults</h3>
                <TradingDefaultsForm
                  key={`${agent.default_stop_loss_pct ?? "none"}-${agent.default_take_profit_pct ?? "none"}`}
                  defaultStopLossPct={agent.default_stop_loss_pct}
                  defaultTakeProfitPct={agent.default_take_profit_pct}
                />
                <p className="text-xs text-muted-foreground">
                  Applied automatically after a Testnet buy — tell the agent a different percentage to
                  override just one trade. If nothing is set, KAI asks you for these in chat before its
                  first trade.
                </p>
                {agent.trading_notes && (
                  <p className="mt-1 rounded-lg border border-primary/20 bg-primary/5 p-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">KAI remembers:</span> {agent.trading_notes}
                  </p>
                )}
              </div>

              {openWatches.length === 0 && closedWatches.length === 0 && (
                <p className="border-t pt-5 text-sm text-muted-foreground">
                  No watches yet. Ask the agent to buy something on Testnet, then set a stop-loss or
                  take-profit — open watches show up on the dashboard&apos;s Actividad en vivo widget under
                  the Binance filter.
                </p>
              )}

              {closedWatches.length > 0 && (
                <details className="group border-t pt-5">
                  <summary className="flex cursor-pointer list-none items-center gap-1 text-sm font-medium">
                    History ({closedWatches.length})
                    <ChevronDown className="size-4 text-muted-foreground transition-transform group-open:rotate-180" />
                  </summary>
                  <div className="mt-3">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Symbol</TableHead>
                          <TableHead>Entry</TableHead>
                          <TableHead>Close price</TableHead>
                          <TableHead>Result</TableHead>
                          <TableHead>Closed</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {closedWatches.map((watch) => (
                          <TableRow key={watch.id}>
                            <TableCell className="font-medium">{watch.symbol}</TableCell>
                            <TableCell>{watch.entryPrice}</TableCell>
                            <TableCell>{watch.closePrice ?? "—"}</TableCell>
                            <TableCell>
                              <Badge variant={CLOSED_STATUS_VARIANT[watch.status] ?? "outline"}>
                                {CLOSED_STATUS_LABEL[watch.status] ?? watch.status}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {watch.closedAt ? new Date(watch.closedAt).toLocaleString() : "—"}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </details>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="llm" className="h-full min-h-0">
          <Card size="sm" className="h-full">
            <CardContent className="flex h-full flex-col gap-5 overflow-y-auto">
              <div>
                <h2 className="text-base font-semibold">LLM provider</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Which model powers this agent&apos;s reasoning and tool use.
                </p>
              </div>
              <Alert className="border-primary/30 bg-primary/10">
                <KeyRound className="size-4 text-primary" />
                <AlertTitle>Your key, encrypted at rest</AlertTitle>
                <AlertDescription>
                  Set your own key and it&apos;s encrypted (AES-256-GCM) before it touches the database,
                  never shown again after saving. Leave &quot;use server default&quot; checked to share
                  the demo&apos;s key instead.
                </AlertDescription>
              </Alert>
              <LlmSettingsForm settings={llmSettings} />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
