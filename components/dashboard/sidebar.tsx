"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { Activity, LayoutDashboard, ShieldAlert, ListChecks, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { AgentStatusBadge } from "@/components/dashboard/agent-status-badge";
import { LogoutButton } from "@/components/dashboard/logout-button";
import type { AgentStatus } from "@/lib/types";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/tasks", label: "Tasks", icon: ListChecks },
  { href: "/dashboard/guardrails", label: "Guardrails", icon: ShieldAlert },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

export function DashboardSidebar({
  agentStatus,
  walletAddress,
}: {
  agentStatus: AgentStatus;
  walletAddress: string;
}) {
  const pathname = usePathname();

  return (
    <nav className="flex h-screen w-56 shrink-0 flex-col gap-2 border-r p-3">
      <div className="mb-4 px-2 py-1">
        <span className="text-lg font-semibold tracking-tight">

          <Image
            src="/logo.svg"
            alt="KAI"
            width={100}
            height={100}
          />
        </span>
      </div>
      {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
        const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "block rounded-[15px] bg-gradient-to-br to-primary/0 p-[2px] outline-none transition-all duration-300",
              active
                ? "from-primary bg-primary/20"
                : "from-primary/0 bg-transparent hover:from-primary hover:bg-primary/70 hover:shadow-[0_0_10px] hover:shadow-primary/50 focus-visible:from-primary focus-visible:bg-primary/70 focus-visible:shadow-[0_0_10px] focus-visible:shadow-primary/50"
            )}
          >
            <div className="flex items-center gap-3 rounded-[13px] px-3 py-2.5 text-sm font-semibold text-foreground transition-colors">
              <Icon className="size-[18px]" />
              {label}
            </div>
          </Link>
        );
      })}

      <div className="mt-auto flex flex-col items-start gap-2 rounded-2xl border border-primary/30 bg-primary/10 p-3">
        <AgentStatusBadge status={agentStatus} />
        <LogoutButton walletAddress={walletAddress} />
      </div>
    </nav>
  );
}
