"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { gsap } from "gsap";
import { Activity, LayoutDashboard, ListChecks, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { LogoutButton } from "@/components/dashboard/logout-button";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/dashboard/tasks", label: "Tasks", icon: ListChecks },
  { href: "/dashboard/activity", label: "Activity", icon: Activity },
  { href: "/dashboard/settings", label: "Settings", icon: Settings },
];

const COLLAPSED_WIDTH = 60;
const EXPANDED_WIDTH = 208;

export function DashboardSidebar({ walletAddress }: { walletAddress: string }) {
  const pathname = usePathname();
  const navRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    gsap.set(nav.querySelectorAll(".dock-label"), { autoAlpha: 0, x: -6 });
  }, []);

  function expand() {
    const nav = navRef.current;
    if (!nav) return;
    gsap.to(nav, { width: EXPANDED_WIDTH, duration: 0.35, ease: "power3.out" });
    gsap.to(nav.querySelectorAll(".dock-label"), {
      autoAlpha: 1,
      x: 0,
      duration: 0.3,
      delay: 0.05,
      stagger: 0.02,
      ease: "power2.out",
    });
  }

  function collapse() {
    const nav = navRef.current;
    if (!nav) return;
    gsap.to(nav, { width: COLLAPSED_WIDTH, duration: 0.3, ease: "power3.inOut" });
    gsap.to(nav.querySelectorAll(".dock-label"), { autoAlpha: 0, x: -6, duration: 0.15, ease: "power2.in" });
  }

  return (
    <nav
      ref={navRef}
      onMouseEnter={expand}
      onMouseLeave={collapse}
      style={{ width: COLLAPSED_WIDTH }}
      className="fixed top-1/2 left-4 z-30 flex -translate-y-1/2 flex-col gap-2 overflow-hidden rounded-2xl border border-border/60 bg-card p-2 shadow-xl shadow-black/20"
    >
      <Link href="/dashboard" className="mb-1 flex h-10 shrink-0 items-center gap-3 overflow-hidden px-[11px]">
        <Image src="/logo.svg" alt="KAI" width={22} height={22} className="shrink-0" />
      </Link>

      <div className="flex flex-col gap-2">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/dashboard" ? pathname === href : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                "flex h-10 shrink-0 items-center gap-3 overflow-hidden rounded-xl px-[11px] transition-colors duration-200",
                active
                  ? "bg-primary/20 text-primary"
                  : "text-muted-foreground hover:bg-primary/70 hover:text-primary-foreground hover:shadow-[0_0_10px] hover:shadow-primary/50"
              )}
            >
              <Icon className="size-[18px] shrink-0" />
              <span className="dock-label text-sm font-medium whitespace-nowrap opacity-0">{label}</span>
            </Link>
          );
        })}
      </div>

      <div className="relative mt-2 flex flex-col overflow-hidden rounded-xl border border-primary/30 bg-primary/10 pt-1">
        {/* eslint-disable-next-line @next/next/no-img-element -- decorative watermark, doesn't need next/image optimization */}
        <img
          src="/frames/frame1.png"
          alt=""
          className="pointer-events-none absolute -right-3 -bottom-3 size-14 object-contain opacity-15"
          draggable={false}
        />
        <div className="relative z-10">
          <LogoutButton walletAddress={walletAddress} compact />
        </div>
      </div>
    </nav>
  );
}
