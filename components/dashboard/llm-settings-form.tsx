"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { updateLlmSettingsAction, type ActionResult } from "@/lib/dashboard-actions";
import type { LlmSettings } from "@/lib/dashboard-data";
import type { LlmProvider } from "@/lib/llm-client";
import { detectApiKey } from "@/lib/api-key-detector";

const INITIAL_STATE: ActionResult = { ok: true };

const PROVIDER_LABEL: Record<LlmProvider, string> = {
  anthropic: "Anthropic (Claude)",
  groq: "Groq",
  openai: "OpenAI",
};

export function LlmSettingsForm({ settings }: { settings: LlmSettings }) {
  const [state, formAction, pending] = useActionState(updateLlmSettingsAction, INITIAL_STATE);
  const [provider, setProvider] = useState<LlmProvider>(settings.provider ?? "anthropic");
  const [useDefault, setUseDefault] = useState(!settings.maskedKey);
  const [apiKey, setApiKey] = useState("");
  const wasPending = useRef(false);
  const detection = detectApiKey(apiKey);

  useEffect(() => {
    if (wasPending.current && !pending && state.ok) {
      toast.success("LLM settings saved.");
    }
    wasPending.current = pending;
  }, [pending, state]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="provider">Provider</Label>
        <Select value={provider} onValueChange={(value) => value && setProvider(value as LlmProvider)}>
          <SelectTrigger id="provider" className="w-full sm:w-64">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(PROVIDER_LABEL) as LlmProvider[]).map((key) => (
              <SelectItem key={key} value={key}>
                {PROVIDER_LABEL[key]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <input type="hidden" name="provider" value={provider} />
      </div>

      <div className="flex items-center gap-2">
        <input
          id="useDefault"
          name="useDefault"
          type="checkbox"
          checked={useDefault}
          onChange={(event) => setUseDefault(event.target.checked)}
          className="size-4 rounded border-input"
        />
        <Label htmlFor="useDefault" className="font-normal">
          Use the server&apos;s shared API key instead of my own
        </Label>
      </div>

      {!useDefault && (
        <div className="flex flex-col gap-2">
          <Label htmlFor="apiKey">
            API key {settings.maskedKey && <span className="text-muted-foreground">(current: {settings.maskedKey})</span>}
          </Label>
          <Input
            id="apiKey"
            name="apiKey"
            type="password"
            autoComplete="off"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            placeholder={settings.maskedKey ? "Leave blank to keep the current key" : "Paste your API key"}
          />
          {apiKey && (
            <p className={detection.isLikelyApiKey ? "text-xs text-emerald-600" : "text-xs text-destructive"}>
              {detection.isLikelyApiKey
                ? `Clave detectada para ${detection.provider === "anthropic" ? "Anthropic" : detection.provider === "groq" ? "Groq" : "OpenAI"}.`
                : "No se reconoce una API key válida. Pegá la clave sin el nombre de la variable."}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Stored encrypted (AES-256-GCM) — never shown again after saving, only masked like{" "}
            {settings.maskedKey ?? "••••ab12"}.
          </p>
        </div>
      )}

      {state.error && (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      )}

      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Saving…" : "Save"}
      </Button>
    </form>
  );
}
