import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { DashboardSidebar } from "@/components/dashboard/sidebar";
import { AutoRefresh } from "@/components/dashboard/auto-refresh";
import { getAgentByOwner } from "@/lib/dashboard-data";
import { getSessionAddress } from "@/lib/auth";
import { CreateAgentForm } from "@/components/dashboard/create-agent-form";

export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  const walletAddress = await getSessionAddress();
  if (!walletAddress) redirect("/login");

  const agent = await getAgentByOwner(walletAddress);

  if (!agent) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <CreateAgentForm />
      </div>
    );
  }

  return (
    <div className="h-screen overflow-hidden">
      <AutoRefresh />
      <DashboardSidebar walletAddress={walletAddress} />
      <main className="h-screen overflow-x-hidden overflow-y-auto bg-muted/20 p-6 pl-23">{children}</main>
    </div>
  );
}
