"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

const SPRITE_FRAMES = [
  "sprite_01_walk.png",
  "sprite_02_sleep.png",
  "sprite_03_curl.png",
  "sprite_04_ball.png",
  "sprite_05_roll_1.png",
  "sprite_06_roll_2.png",
  "sprite_07_roll_3.png",
  "sprite_08_curl_small.png",
  "sprite_09_roll_side.png",
  "sprite_10_walk_small.png",
  "sprite_11_walk.png",
] as const;

const FRAME_INTERVAL_MS = 140;

export function KaiSpriteAnimation() {
  const [frameIndex, setFrameIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    const preloadedImages = SPRITE_FRAMES.map((frame) => {
      const image = new window.Image();
      image.src = `/sprites/${frame}`;
      return image;
    });
    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mediaQuery.matches) return;

    const interval = window.setInterval(() => {
      if (!isPaused) {
        setFrameIndex((current) => (current + 1) % SPRITE_FRAMES.length);
      }
    }, FRAME_INTERVAL_MS);

    return () => {
      window.clearInterval(interval);
      preloadedImages.forEach((image) => image.remove());
    };
  }, [isPaused]);

  return (
    <div
      className="flex h-52 w-full shrink-0 items-center justify-center rounded-2xl border border-primary/20 bg-primary/5 p-4"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      aria-label="KAI animated sprite"
    >
      <Image
        src={`/sprites/${SPRITE_FRAMES[frameIndex]}`}
        alt="KAI"
        width={340}
        height={260}
        priority
        className="h-full w-full object-contain transition-opacity duration-75"
      />
    </div>
  );
}
