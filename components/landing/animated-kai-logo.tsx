"use client";

import { useRef } from "react";
import Link from "next/link";
import { gsap } from "gsap";

const logoPaths = [
  "M611.017 240.936V110.983H675.656V236.907C675.656 253.566 689.181 267.092 705.84 267.092H722V325.426C722 325.426 698.846 325.632 695.713 325.632C648.968 325.632 611.017 287.681 611.017 240.936Z",
  "M602.902 32.5364C608.248 13.7632 625.537 0 646.015 0C670.752 0 690.835 20.0831 690.835 44.8201C690.835 69.5572 670.752 89.6402 646.015 89.6402C642.928 89.6402 639.913 89.3281 637.002 88.7329C629.583 67.6315 617.865 48.5485 602.902 32.5364Z",
  "M601.662 38.3344C613.697 52.5256 623.305 68.8389 629.843 86.6291C613.088 80.1372 601.195 63.8568 601.195 44.8201C601.195 42.6176 601.354 40.4528 601.662 38.3344Z",
  "M242.699 265.872V325.632H204.892V325.625C204.486 325.63 204.08 325.632 203.672 325.632C156.286 325.632 116.946 290.91 109.728 245.543C114.293 246.355 118.992 246.778 123.789 246.778C141.12 246.778 157.17 241.247 170.267 231.855C171.883 250.898 187.872 265.872 207.331 265.872H242.699Z",
  "M62.199 235.382V326.852H0V0.000183105H62.199V178.057H112.203C112.406 178.06 112.609 178.061 112.812 178.061C139.737 178.061 161.596 156.202 161.596 129.277V110.983H221.238C221.719 115.186 221.966 119.459 221.966 123.789C221.966 125.629 221.922 127.459 221.833 129.277C218.997 187.718 171.117 234.418 112.203 235.367L62.199 235.382Z",
  "M498.814 325.632H370.757C369.121 325.632 367.496 325.596 365.878 325.524C308.905 322.969 263.432 275.907 263.432 218.308C263.432 161.947 306.971 115.675 362.22 111.319C365.037 111.097 367.883 110.983 370.757 110.983H431.866C435.527 110.983 439.146 111.168 442.713 111.526C474.782 114.751 502.706 132.118 520.146 157.289C522.321 160.428 524.333 163.689 526.17 167.06C534.472 182.292 535.531 199.753 535.531 218.308C535.531 218.608 535.896 228.605 535.896 233.841C535.896 236.405 536.179 238.903 536.716 241.307C540.124 256.569 553.762 267.989 570.045 267.989H581.747V323.721C576.191 324.81 570.452 325.381 564.582 325.381C515.247 325.381 475.193 285.054 475.193 235.382C475.193 234.9 474.681 214.042 474.711 212.916C475.404 188.002 454.612 171.963 429.257 171.963H374.864C348.365 171.963 326.851 193.477 326.851 219.976C326.851 246.476 348.365 267.989 374.864 267.989H459.787L488.057 309.745L487.939 309.816L498.814 325.632Z",
] as const;

export function AnimatedKaiLogo() {
  const svgRef = useRef<SVGSVGElement>(null);
  const animate = (entering: boolean) => {
    const svg = svgRef.current;
    if (!svg || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const paths = svg.querySelectorAll<SVGPathElement>("[data-logo-path]");
    const dots = svg.querySelectorAll<SVGPathElement>("[data-logo-dot]");
    gsap.killTweensOf([svg, ...paths, ...dots]);
    if (!entering) {
      gsap.to(svg, { scale: 1, rotate: 0, duration: 0.3 });
      gsap.to(paths, { fillOpacity: 1, strokeOpacity: 0, strokeDashoffset: 1500, duration: 0.3 });
      return;
    }
    gsap.timeline()
      .to(svg, { scale: 1.07, rotate: -1.2, duration: 0.4, ease: "back.out(2)" }, 0)
      .to(paths, { fillOpacity: 0.16, strokeOpacity: 1, strokeDashoffset: 0, duration: 0.68, stagger: 0.04, ease: "power2.out" }, 0)
      .to(dots, { y: -16, duration: 0.22, yoyo: true, repeat: 1, ease: "power2.out" }, 0.1);
  };

  return (
    <Link href="/" aria-label="KAI home" onPointerEnter={() => animate(true)} onPointerLeave={() => animate(false)} onFocus={() => animate(true)} onBlur={() => animate(false)} className="rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
      <svg ref={svgRef} viewBox="0 0 722 327" className="h-7 w-[62px] overflow-visible" aria-hidden="true" style={{ transformOrigin: "center" }}>
        {logoPaths.map((path, index) => (
          <path key={path} d={path} data-logo-path="true" data-logo-dot={index === 1 || index === 2 ? "true" : undefined} fill="#6437BD" fillRule="evenodd" clipRule="evenodd" />
        ))}
        <style>{`[data-logo-path] { stroke: #A855F7; stroke-width: 6; stroke-linejoin: round; stroke-dasharray: 1500; stroke-dashoffset: 1500; stroke-opacity: 0; }`}</style>
      </svg>
    </Link>
  );
}
