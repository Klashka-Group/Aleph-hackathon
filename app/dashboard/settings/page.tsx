import { KeyRound } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAgentByOwner, getLlmSettings } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { LlmSettingsForm } from "@/components/dashboard/llm-settings-form";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) return null;
  const agent = await getAgentByOwner(walletAddress);
  if (!agent) return null;

  const settings = await getLlmSettings(agent.id);

  return (
    <div className="flex flex-col gap-4">
      <Alert className="border-primary/30 bg-primary/10">
        <KeyRound className="size-4 text-primary" />
        <AlertTitle>Your key, encrypted at rest</AlertTitle>
        <AlertDescription>
          If you set your own API key here, it&apos;s encrypted (AES-256-GCM) before it ever touches the
          database and is never shown again after saving — only a masked hint. Leave &quot;use server
          default&quot; checked to keep sharing the demo&apos;s key instead.
        </AlertDescription>
      </Alert>

      <Card size="sm">
        <CardHeader>
          <CardTitle className="text-base">LLM provider</CardTitle>
          <CardDescription>Which model powers this agent&apos;s reasoning and tool use.</CardDescription>
        </CardHeader>
        <CardContent>
          <LlmSettingsForm settings={settings} />
        </CardContent>
      </Card>
    </div>
  );
}
