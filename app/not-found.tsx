import Link from "next/link";
import Image from "next/image";
import { buttonVariants } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-background px-6 text-center">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-1/2 size-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/15 blur-[120px]"
      />

      <div className="relative z-10 flex flex-col items-center gap-6">
        <Image
          src="/frames/frame1.png"
          alt=""
          width={96}
          height={96}
          style={{ width: "auto" }}
          className="h-24 opacity-90"
          priority
        />

        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold tracking-widest text-primary">404</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">This page doesn&apos;t exist</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            KAI looked everywhere and couldn&apos;t find what you&apos;re after. The link might be broken,
            or the page may have moved.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/" className={buttonVariants()}>
            Back to home
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: "outline" })}>
            Go to dashboard
          </Link>
        </div>
      </div>
    </div>
  );
}
