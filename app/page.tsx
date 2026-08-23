import { LandingNavbar } from "@/components/landing/landing-navbar";
import ColorBends from "@/components/landing/color-bends-background";
import DotField from "@/components/DotField";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingBento } from "@/components/landing/landing-bento";
import { LandingFooter } from "@/components/landing/landing-footer";
import { TechnologyMarquee } from "@/components/landing/technology-marquee";

export default function Home() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <Badge variant="secondary">Tether WDK Track 1</Badge>
        <h1 className="text-3xl font-semibold tracking-tight">KAI</h1>
        <p className="max-w-md text-muted-foreground">
          KAI is a financial permission layer for autonomous AI agents — WDK-powered
          wallet, spending policies, and human-in-the-loop approvals.
        </p>
      </div>

      <div className="grid w-full max-w-2xl gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Foundation</CardTitle>
            <CardDescription>M0</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Next.js, Supabase, WDK, Claude API
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Dashboard</CardTitle>
            <CardDescription>M5</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Coming next — see /dashboard
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Health check</CardTitle>
            <CardDescription>/api/health</CardDescription>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            Verifies Claude, Supabase &amp; WDK wiring
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
