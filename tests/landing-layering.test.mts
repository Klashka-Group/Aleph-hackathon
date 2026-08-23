import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

test("hero transition stays behind the hero text layer", () => {
  const pageSource = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.match(pageSource, /bottom-0 z-\[2\][^\n]*from-transparent/);
  assert.doesNotMatch(pageSource, /bottom-0 z-20[^\n]*from-transparent/);
});

test("crypto marquee appears before the bento section", () => {
  const pageSource = readFileSync(new URL("../app/page.tsx", import.meta.url), "utf8");

  assert.ok(pageSource.indexOf("<TechnologyMarquee />") < pageSource.indexOf("<LandingBento />"));
});
