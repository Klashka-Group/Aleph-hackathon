"use client";

import { Fragment, useEffect, useRef } from "react";
import {
  Check,
  CircleDollarSign,
  LockKeyhole,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { gsap } from "gsap";

const FLOW_STEPS = [
  { index: "01", label: "Discover", title: "HTTP 402", detail: "API requests $0.03" },
  { index: "02", label: "Authorize", title: "Policy cleared", detail: "Below the daily limit" },
  { index: "03", label: "Settle", title: "Payment final", detail: "USD₮ signed via WDK" },
] as const;

const AUDIT_EVENTS = [
  { time: "10:42:08", label: "Request", detail: "HTTP 402" },
  { time: "10:42:08", label: "Policy", detail: "Within limit" },
  { time: "10:42:09", label: "Wallet", detail: "Signed locally" },
  { time: "10:42:10", label: "Payment", detail: "$0.03 USD₮" },
  { time: "10:42:11", label: "Complete", detail: "200 OK" },
] as const;

const cardClass =
  "group relative isolate overflow-hidden rounded-[1.75rem] border border-white/[0.09] text-white shadow-[0_32px_90px_rgba(0,0,0,0.38),inset_0_1px_0_rgba(255,255,255,0.035)] backdrop-blur-xl";

export function LandingBento() {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const cards = Array.from(section.querySelectorAll<HTMLElement>("[data-bento-card]"));
    let revealContext: gsap.Context | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;

        revealContext = gsap.context(() => {
          gsap
            .timeline()
            .from("[data-bento-heading]", {
              autoAlpha: 0,
              y: 26,
              duration: 0.65,
              ease: "power3.out",
            })
            .from(
              cards,
              {
                autoAlpha: 0,
                y: 42,
                scale: 0.98,
                duration: 0.78,
                stagger: 0.08,
                ease: "power3.out",
              },
              "-=0.34",
            )
            .from(
              "[data-flow-step]",
              { autoAlpha: 0, y: 16, duration: 0.42, stagger: 0.12, ease: "power2.out" },
              "-=0.42",
            )
            .from(
              "[data-flow-line]",
              {
                scale: 0,
                transformOrigin: "center",
                duration: 0.46,
                stagger: 0.1,
                ease: "power2.out",
              },
              "-=0.42",
            )
            .fromTo(
              "[data-bento-ring]",
              { strokeDashoffset: 264 },
              { strokeDashoffset: 79, duration: 1.15, ease: "power3.out" },
              "-=0.48",
            )
            .fromTo(
              "[data-audit-line]",
              { scaleX: 0 },
              {
                scaleX: 1,
                transformOrigin: "left center",
                duration: 1.1,
                ease: "power2.out",
              },
              "-=0.72",
            )
            .from(
              "[data-audit-event]",
              { autoAlpha: 0, y: 12, duration: 0.4, stagger: 0.1, ease: "power2.out" },
              "-=0.72",
            );
        }, section);
        observer.disconnect();
      },
      { threshold: 0.12 },
    );

    const handlers = cards.map((card) => {
      const enter = () =>
        gsap.to(card, {
          y: -5,
          borderColor: "rgba(168,85,247,.32)",
          duration: 0.28,
          ease: "power2.out",
        });
      const leave = () =>
        gsap.to(card, {
          y: 0,
          borderColor: "rgba(255,255,255,.09)",
          duration: 0.32,
          ease: "power2.out",
        });

      card.addEventListener("pointerenter", enter);
      card.addEventListener("pointerleave", leave);
      return { card, enter, leave };
    });

    observer.observe(section);
    return () => {
      observer.disconnect();
      revealContext?.revert();
      handlers.forEach(({ card, enter, leave }) => {
        card.removeEventListener("pointerenter", enter);
        card.removeEventListener("pointerleave", leave);
      });
    };
  }, []);

  return (
    <section
      ref={sectionRef}
      id="how-it-works"
      className="relative isolate w-full scroll-mt-28 overflow-hidden bg-black py-24 text-white sm:py-30"
    >
      <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
        <div className="absolute inset-0 bg-[linear-gradient(180deg,#000000_0%,#0b0910_48%,#000000_100%)]" />
        <div className="absolute -left-72 top-36 size-[34rem] rounded-full bg-[#6437bd]/12 blur-[150px]" />
        <div className="absolute -right-72 bottom-12 size-[38rem] rounded-full bg-[#a855f7]/8 blur-[170px]" />
        <div className="absolute inset-0 opacity-[0.035] [background-image:radial-gradient(white_1px,transparent_1px)] [background-size:26px_26px] [mask-image:linear-gradient(to_bottom,transparent_0%,black_38%,black_100%)]" />
        <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black via-black/80 to-transparent" />
      </div>

      <div
        data-bento-content="true"
        className="relative z-10 mx-auto w-full max-w-7xl px-5 sm:px-6 lg:px-8"
      >
        <div
          data-bento-heading
          className="mb-12 grid gap-7 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end"
        >
          <div className="max-w-3xl">
            <div className="mb-4 flex items-center gap-3 text-xs font-bold tracking-[0.18em] text-[#b88cff] uppercase">
              <span className="h-px w-8 bg-[#8b5cf6]" />
              Financial autonomy, bounded
            </div>
            <h2 className="text-4xl leading-[1.02] font-semibold tracking-[-0.045em] sm:text-5xl lg:text-6xl">
              Every payment has a path.
              <span className="block text-white/48">Every path has a rule.</span>
            </h2>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-12">
          <article
            data-bento-card
            id="wdk"
            className={`${cardClass} min-h-0 scroll-mt-28 bg-[#19161f] p-6 sm:min-h-[500px] sm:p-8 md:col-span-2 lg:col-span-8 lg:row-span-2`}
          >
            <div
              className="pointer-events-none absolute -right-28 -top-32 z-0 size-80 rounded-full bg-[#6437bd]/16 blur-3xl transition-opacity duration-500 group-hover:opacity-80"
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full flex-col">
              <div className="flex items-start justify-between gap-4">
                <div className="flex size-11 items-center justify-center rounded-2xl border border-white/10 bg-[#6437bd] shadow-[0_12px_36px_rgba(100,55,189,.32)]">
                  <CircleDollarSign className="size-5" aria-hidden="true" />
                </div>
                <span className="rounded-full border border-[#a855f7]/24 bg-[#a855f7]/9 px-3 py-1 font-mono text-[10px] tracking-[0.12em] text-[#d2b5ff]">
                  x402 · WDK · USD₮
                </span>
              </div>

              <h3 className="mt-6 max-w-2xl text-2xl font-semibold tracking-[-0.025em] sm:text-3xl">
                Autonomous x402 payments, with control at every checkpoint.
              </h3>
              <p className="mt-3 max-w-xl text-sm leading-6 text-white/60">
                KAI reads the price, validates the policy, signs with WDK, and retries the request
                only after every condition clears.
              </p>

              <div className="mt-9 rounded-[1.4rem] border border-white/[0.08] bg-black/34 p-4 sm:mt-auto sm:p-5">
                <div className="flex items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
                  <div className="flex items-center gap-2 text-xs font-medium text-white/64">
                    <span className="size-1.5 rounded-full bg-emerald-300 shadow-[0_0_12px_rgba(110,231,183,.8)]" />
                    Live payment trace
                  </div>
                  <span className="font-mono text-xs font-semibold text-white">$0.03 USD₮</span>
                </div>

                <div className="mt-5 grid gap-0 sm:grid-cols-[minmax(0,1fr)_40px_minmax(0,1fr)_40px_minmax(0,1fr)] sm:items-center">
                  {FLOW_STEPS.map((step, index) => (
                    <Fragment key={step.index}>
                      <div
                        data-flow-step
                        className="relative rounded-2xl border border-white/[0.075] bg-white/[0.025] p-4"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-mono text-[10px] tracking-[0.14em] text-[#b88cff] uppercase">
                            {step.index} · {step.label}
                          </span>
                          <Check className="size-3.5 text-emerald-300" aria-hidden="true" />
                        </div>
                        <p className="mt-4 text-sm font-semibold text-white">{step.title}</p>
                        <p className="mt-1 text-xs leading-5 text-white/50">{step.detail}</p>
                      </div>
                      {index < FLOW_STEPS.length - 1 && (
                        <div
                          data-flow-line
                          className="relative mx-5 h-7 w-px bg-white/12 sm:mx-0 sm:h-px sm:w-full"
                          aria-hidden="true"
                        >
                          <span className="absolute left-1/2 top-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#b88cff] shadow-[0_0_10px_rgba(184,140,255,.7)]" />
                        </div>
                      )}
                    </Fragment>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex items-center gap-2 text-[11px] text-white/50">
                <LockKeyhole className="size-3.5 text-[#b88cff]" aria-hidden="true" />
                Keys remain server-side. Every decision is recorded.
              </div>
            </div>
          </article>

          <article
            data-bento-card
            id="guardrails"
            className={`${cardClass} min-h-[248px] scroll-mt-28 bg-[#141217] p-6 sm:p-7 lg:col-span-4`}
          >
            <div className="relative z-10">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-[10px] tracking-[0.15em] text-[#b88cff] uppercase">
                    Guardrails
                  </p>
                  <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
                    A budget the agent cannot bypass
                  </h3>
                </div>
                <ShieldCheck className="size-5 text-[#b88cff]" aria-hidden="true" />
              </div>

              <div className="mt-7 grid grid-cols-[108px_minmax(0,1fr)] items-center gap-5">
                <div className="relative size-[108px]">
                  <svg viewBox="0 0 100 100" className="size-full -rotate-90" aria-hidden="true">
                    <circle
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="7"
                      className="text-white/[0.07]"
                    />
                    <circle
                      data-bento-ring
                      cx="50"
                      cy="50"
                      r="42"
                      fill="none"
                      stroke="#9b6ce4"
                      strokeWidth="7"
                      strokeLinecap="round"
                      strokeDasharray="264"
                      strokeDashoffset="79"
                    />
                  </svg>
                  <span
                    className="absolute inset-0 grid place-content-center text-center"
                    aria-label="70% remaining"
                  >
                    <span className="text-lg font-semibold">70%</span>
                    <span className="mt-0.5 font-mono text-[8px] tracking-[0.12em] text-white/42 uppercase">
                      remaining
                    </span>
                  </span>
                </div>
                <div>
                  <p className="font-mono text-[9px] tracking-[0.13em] text-white/42 uppercase">
                    Available today
                  </p>
                  <p className="mt-1 text-2xl font-semibold tracking-tight">$0.35</p>
                  <div className="mt-3 h-px w-full bg-white/[0.08]" />
                  <p className="mt-3 flex items-center justify-between text-xs text-white/52">
                    <span>Daily cap</span>
                    <span className="font-mono text-white/72">$0.50</span>
                  </p>
                </div>
              </div>
            </div>
          </article>

          <article
            data-bento-card
            className={`${cardClass} min-h-[248px] bg-[#141217] p-6 sm:p-7 lg:col-span-4`}
          >
            <div className="relative z-10">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-mono text-[10px] tracking-[0.15em] text-[#b88cff] uppercase">
                      Human approval
                    </p>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[8px] tracking-[0.12em] text-white/48 uppercase">
                      Demo preview
                    </span>
                  </div>
                  <h3 className="mt-2 text-xl font-semibold tracking-[-0.02em]">
                    You decide when the amount matters
                  </h3>
                </div>
                <UserCheck className="size-5 shrink-0 text-[#b88cff]" aria-hidden="true" />
              </div>

              <div className="mt-6 rounded-2xl border border-white/[0.08] bg-black/25 p-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs font-medium text-white/76">Premium market data</p>
                    <p className="mt-1 text-[11px] text-white/46">api.market.example</p>
                  </div>
                  <span className="font-mono text-sm font-semibold text-white">$0.80</span>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.055] px-3 py-2.5">
                  <span className="flex items-center gap-2 text-xs font-medium text-amber-200">
                    <span className="size-1.5 animate-pulse rounded-full bg-amber-300" />
                    Waiting for your approval
                  </span>
                  <span className="font-mono text-[9px] text-amber-100/48">&gt; $0.50</span>
                </div>
              </div>
            </div>
          </article>

          <article
            data-bento-card
            className={`${cardClass} bg-[#111014] p-6 sm:p-8 md:col-span-2 lg:col-span-12`}
          >
            <div className="relative z-10 grid gap-9 lg:grid-cols-[0.72fr_1.28fr] lg:items-center">
              <div>
                <p className="font-mono text-[10px] tracking-[0.15em] text-[#b88cff] uppercase">
                  Audit trail
                </p>
                <h3 className="mt-2 text-2xl font-semibold tracking-[-0.025em]">
                  One transaction. Five verifiable events.
                </h3>
                <p className="mt-3 max-w-md text-sm leading-6 text-white/56">
                  Every request, rule check, signature, and settlement stays visible in the order
                  it happened.
                </p>
              </div>

              <div className="relative">
                <span
                  data-audit-line
                  className="absolute left-[10%] right-[10%] top-[0.45rem] hidden h-px bg-gradient-to-r from-[#7043bd] via-[#b88cff] to-[#7043bd] sm:block"
                  aria-hidden="true"
                />
                <ol className="grid gap-3 sm:grid-cols-5 sm:gap-2">
                  {AUDIT_EVENTS.map((event) => (
                    <li
                      key={event.label}
                      data-audit-event="true"
                      className="relative grid grid-cols-[18px_minmax(0,1fr)] gap-x-3 rounded-xl border border-white/[0.07] bg-white/[0.022] p-3 sm:block sm:border-0 sm:bg-transparent sm:p-0 sm:text-center"
                    >
                      <span className="relative z-10 mt-0.5 grid size-4 place-items-center rounded-full border border-[#b88cff]/60 bg-[#111014] sm:mx-auto sm:mt-0">
                        <span className="size-1.5 rounded-full bg-[#b88cff]" />
                      </span>
                      <div>
                        <p className="font-mono text-[9px] tracking-[0.08em] text-white/40 sm:mt-3">
                          {event.time}
                        </p>
                        <p className="mt-1 text-xs font-semibold text-white/82">{event.label}</p>
                        <p className="mt-0.5 text-[10px] text-white/46">{event.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
