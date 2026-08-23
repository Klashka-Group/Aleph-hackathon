import type { ReactNode } from "react";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { AgentStatusBadge } from "@/components/dashboard/agent-status-badge";
import { AutoRefresh } from "@/components/dashboard/auto-refresh";
import { getPrimaryAgent } from "@/lib/dashboard-data";
import { CreateAgentForm } from "@/components/dashboard/create-agent-form";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const agent = await getPrimaryAgent();

  if (!agent) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <CreateAgentForm />
      </div>
    );
  }

  return (
    <div className="flex min-h-screen">
      <AutoRefresh />
      <DashboardSidebar />
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b bg-background px-6 py-3">
          <div>
            <p className="text-sm text-muted-foreground">Agent</p>
            <p className="font-medium">{agent.name}</p>
          </div>
          <AgentStatusBadge status={agent.status} />
        </header>
        <main className="flex-1 overflow-auto bg-muted/20 p-6">{children}</main>
      </div>
    </div>
  );
}
