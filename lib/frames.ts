import { readdirSync } from "node:fs";
import path from "node:path";

const FRAMES_DIR = path.join(process.cwd(), "public", "frames");
const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif"]);

/**
 * Web-servable paths for every image in public/frames, naturally sorted
 * (frame2 before frame10) — used to sprite-animate the autonomous-mode
 * overlay. Drop new frameN.* files in that folder and they're picked up on
 * the next page load, no code change needed.
 */
export function getAutonomousFrames(): string[] {
  let files: string[];
  try {
    files = readdirSync(FRAMES_DIR);
  } catch {
    return [];
  }
  return files
    .filter((file) => IMAGE_EXTENSIONS.has(path.extname(file).toLowerCase()))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((file) => `/frames/${file}`);
}
