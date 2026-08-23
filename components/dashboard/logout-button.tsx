"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

function shortenAddress(address: string): string {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function LogoutButton({ walletAddress, compact = false }: { walletAddress: string; compact?: boolean }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (compact) {
    return (
      <button
        type="button"
        onClick={logout}
        disabled={pending}
        title={`${shortenAddress(walletAddress)} — cerrar sesión`}
        className="flex h-10 w-full shrink-0 items-center gap-3 overflow-hidden rounded-xl px-[11px] text-muted-foreground transition-colors duration-200 hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-50"
      >
        <LogOut className="size-[18px] shrink-0" />
        <span className="dock-label truncate font-mono text-xs whitespace-nowrap opacity-0">
          {shortenAddress(walletAddress)}
        </span>
      </button>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="font-mono text-xs text-muted-foreground">{shortenAddress(walletAddress)}</span>
      <Button variant="ghost" size="icon" onClick={logout} disabled={pending} title="Cerrar sesión">
        <LogOut className="size-4" />
      </Button>
    </div>
  );
}
