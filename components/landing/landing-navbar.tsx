import Link from "next/link";
import { Menu } from "lucide-react";
import { AnimatedKaiLogo } from "@/components/landing/animated-kai-logo";

const NAV_ITEMS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#guardrails", label: "Guardrails" },
  { href: "#wdk", label: "Built with WDK" },
] as const;

export function LandingNavbar() {
  return (
    <header className="sticky top-0 z-50 px-4 pt-4 sm:px-6">
      <nav
        aria-label="Main navigation"
        className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between rounded-2xl border border-border/70 bg-background/90 px-5 shadow-lg shadow-foreground/5 backdrop-blur-xl sm:px-6 lg:px-8"
      >
        <AnimatedKaiLogo />

        <div className="hidden items-center gap-8 md:flex">
          {NAV_ITEMS.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {item.label}
            </Link>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/dashboard"
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-lg bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-all hover:bg-primary/85 hover:shadow-[0_0_16px] hover:shadow-primary/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            Launch dashboard
          </Link>

          <details className="group relative md:hidden">
            <summary
              aria-label="Open navigation menu"
              className="flex size-9 cursor-pointer list-none items-center justify-center rounded-lg border bg-background text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden"
            >
              <Menu className="size-4" aria-hidden="true" />
              <span className="sr-only">Navigation menu</span>
            </summary>
            <div className="absolute right-0 top-12 flex w-56 flex-col gap-1 rounded-xl bg-card p-2 shadow-xl ring-1 ring-foreground/10">
              {NAV_ITEMS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-lg px-3 py-2.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </details>
        </div>
      </nav>
    </header>
  );
}
