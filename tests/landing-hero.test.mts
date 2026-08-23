import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingHero } from "../components/landing/landing-hero.tsx";

test("landing hero presents the product message and launch action", () => {
  const html = renderToStaticMarkup(createElement(LandingHero));

  assert.match(html, />New</);
  assert.match(html, />Autonomous payments</);
  assert.match(html, /<h1[^>]*>.*AI agents can spend\..*You stay in control\..*<\/h1>/s);
  assert.match(html, /href="\/dashboard"[^>]*>Launch dashboard/);
});
