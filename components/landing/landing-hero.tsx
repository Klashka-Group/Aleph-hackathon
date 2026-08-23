"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { gsap } from "gsap";

export function LandingHero() {
  const heroRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const hero = heroRef.current;
    if (!hero || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const context = gsap.context(() => {
      gsap.from("[data-hero-reveal]", {
        autoAlpha: 0,
        y: 44,
        filter: "blur(12px)",
        duration: 1.05,
        stagger: 0.11,
        ease: "power3.out",
        clearProps: "filter,transform,opacity,visibility",
      });
    }, hero);

    return () => context.revert();
  }, []);

  return (
    <section
      ref={heroRef}
      className="relative z-10 mx-auto flex min-h-[calc(100svh-5rem)] w-full max-w-7xl flex-col items-start justify-center px-5 py-20 text-left sm:px-6 lg:px-8"
    >
      <Link
        data-hero-reveal
        href="#how-it-works"
        className="group mb-7 inline-flex items-center gap-2 rounded-full border border-primary/20 bg-background/70 p-1 pr-3 text-xs font-semibold text-foreground shadow-sm backdrop-blur-md transition-colors hover:border-primary/40 hover:bg-background/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <span className="rounded-full bg-primary px-2.5 py-1 text-primary-foreground">
          New
        </span>
        <span>Autonomous payments</span>
        <ArrowRight className="size-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
      </Link>

      <h1 className="max-w-6xl text-[clamp(3.4rem,8.4vw,8.75rem)] leading-[0.88] font-semibold tracking-[-0.065em] text-foreground">
        <span data-hero-reveal className="block">AI agents can spend.</span>
        <span data-hero-reveal className="block text-primary">You stay in control.</span>
      </h1>

      <p
        data-hero-reveal
        className="mt-8 max-w-xl text-base leading-7 text-muted-foreground sm:text-lg"
      >
        Give autonomous agents a USD₮ wallet with enforceable budgets,
        human approvals, and a complete audit trail.
      </p>

      <div data-hero-reveal className="mt-8 flex flex-wrap justify-start gap-3">
        <Link
          href="/dashboard"
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/20 transition-all hover:-translate-y-0.5 hover:bg-primary/85 hover:shadow-primary/30 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Launch dashboard
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
