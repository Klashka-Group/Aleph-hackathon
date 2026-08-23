import { LandingNavbar } from "@/components/landing/landing-navbar";
import ColorBends from "@/components/landing/color-bends-background";
import DotField from "@/components/DotField";
import { LandingHero } from "@/components/landing/landing-hero";
import { LandingBento } from "@/components/landing/landing-bento";
import { LandingFooter } from "@/components/landing/landing-footer";
import { TechnologyMarquee } from "@/components/landing/technology-marquee";

export default function Home() {
  return (
    <div className="relative isolate min-h-screen overflow-x-clip bg-background">
      <LandingNavbar />
      <main className="relative z-10 flex flex-1 flex-col">
        <div className="relative isolate -mt-20 min-h-screen overflow-hidden pt-20">
          <ColorBends
            colors={["#6437bd"]}
            rotation={90}
            speed={0.2}
            scale={1}
            frequency={1}
            mouseInfluence={0}
            warpStrength={1}
            noise={0.15}
            parallax={0.5}
            iterations={1}
            intensity={1.5}
            bandWidth={4}
            fadeTop={0.95}
            transparent
            autoRotate={0}
          />
          <div className="pointer-events-none absolute inset-0 z-[1] opacity-75" aria-hidden="true">
            <DotField
              dotRadius={1.25}
              dotSpacing={18}
              cursorRadius={360}
              bulgeStrength={42}
              gradientFrom="rgba(100, 55, 189, 0.42)"
              gradientTo="rgba(168, 85, 247, 0.2)"
            />
          </div>
          <LandingHero />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 z-[2] h-56 bg-gradient-to-b from-transparent via-black/55 to-black sm:h-72"
            aria-hidden="true"
          />
        </div>
        <TechnologyMarquee />
        <LandingBento />
      </main>
      <LandingFooter />
    </div>
  );
}
