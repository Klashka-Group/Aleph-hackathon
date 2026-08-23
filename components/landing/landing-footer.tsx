"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { gsap } from "gsap";
import { AnimatedKaiLogo } from "@/components/landing/animated-kai-logo";

const FOOTER_LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#guardrails", label: "Guardrails" },
  { href: "#wdk", label: "Built with WDK" },
] as const;

const PAYMENT_RAIL = ["WDK", "x402", "USD₮"] as const;

export function LandingFooter() {
  const footerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const footer = footerRef.current;
    if (!footer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    let context: gsap.Context | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;

        context = gsap.context(() => {
          gsap.from("[data-footer-reveal]", {
            autoAlpha: 0,
            y: 28,
            duration: 0.75,
            stagger: 0.09,
            ease: "power3.out",
            clearProps: "opacity,transform,visibility",
          });
        }, footer);
        observer.disconnect();
      },
      { threshold: 0.15 },
    );

    observer.observe(footer);

    return () => {
      observer.disconnect();
      context?.revert();
    };
  }, []);

  return (
    <footer
      ref={footerRef}
      id="site-footer"
      className="relative z-10 scroll-mt-24 overflow-hidden border border-border/70 bg-background/90 px-5 pb-8 pt-20 text-foreground shadow-lg shadow-foreground/5 backdrop-blur-xl sm:px-6 sm:pt-24 lg:px-8"
    >
      <div
        className="pointer-events-none absolute -left-24 top-14 z-0 size-80 rounded-full bg-primary/10 blur-[120px]"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -right-20 bottom-0 z-0 size-96 rounded-full bg-primary/8 blur-[140px]"
        aria-hidden="true"
      />

      <div data-footer-content="true" className="relative z-10 mx-auto w-full max-w-7xl">
        <div
          data-footer-reveal
          className="relative overflow-hidden rounded-[2rem] border border-border/70 bg-background/90 px-6 py-9 shadow-lg shadow-foreground/5 backdrop-blur-xl sm:px-9 sm:py-11 lg:px-12"
        >
          <div
            className="pointer-events-none absolute right-[-8%] top-[-70%] z-0 size-80 rounded-full bg-primary/15 blur-3xl"
            aria-hidden="true"
          />

          <div className="relative z-10 grid items-end gap-10 lg:grid-cols-[minmax(0,1fr)_auto]">
            <div className="max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">
                Ready for autonomous commerce
              </p>
              <h2 className="mt-4 text-3xl font-semibold leading-[1.02] tracking-[-0.045em] sm:text-5xl lg:text-6xl">
                Give your agent a wallet.
                <span className="block text-muted-foreground">Keep the final say.</span>
              </h2>
            </div>

            <Link
              href="/dashboard"
              target="_blank"
              rel="noopener noreferrer"
              className="group inline-flex h-12 w-fit items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:bg-primary/85 hover:shadow-[0_0_16px] hover:shadow-primary/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Launch dashboard
              <ArrowUpRight
                className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                aria-hidden="true"
              />
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
          </div>

          <div className="relative z-10 mt-10 flex items-center gap-3 border-t border-border/70 pt-6 sm:gap-4">
            <span
              className="pointer-events-none z-0 size-2 shrink-0 rounded-full bg-primary shadow-[0_0_0_5px] shadow-primary/10 motion-safe:animate-pulse"
              aria-hidden="true"
            />
            <span
              className="pointer-events-none z-0 h-px flex-1 bg-gradient-to-r from-primary/60 via-primary/30 to-transparent"
              aria-hidden="true"
            />
            <ul className="flex flex-wrap justify-end gap-2" aria-label="Payment technology">
              {PAYMENT_RAIL.map((technology) => (
                <li
                  key={technology}
                  className="rounded-full border border-border/70 bg-background/70 px-3 py-1.5 font-mono text-[10px] font-semibold tracking-[0.12em] text-primary shadow-sm sm:text-xs"
                >
                  {technology}
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div
          data-footer-reveal
          className="grid gap-10 px-1 pb-10 pt-14 md:grid-cols-[minmax(0,1fr)_auto] md:items-start"
        >
          <div className="max-w-sm">
            <AnimatedKaiLogo />
            <p className="mt-5 text-sm leading-6 text-muted-foreground">
              Programmable payments for autonomous agents, with budgets and
              human approval built in.
            </p>
          </div>

          <nav aria-label="Footer navigation">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-muted-foreground">
              Explore
            </p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-3 sm:gap-7">
              {FOOTER_LINKS.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="rounded-sm text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div
          data-footer-reveal
          className="flex flex-col gap-3 border-t border-border/70 px-1 pt-6 text-xs text-muted-foreground sm:flex-row sm:items-center sm:justify-between"
        >
          <p>&copy; 2026 KAI. Built for agents that transact.</p>
          <p>Powered by WDK · Paid via x402 · Settled in USD₮</p>
        </div>
      </div>
    </footer>
  );
}
