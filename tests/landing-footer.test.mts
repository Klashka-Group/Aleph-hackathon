import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingFooter } from "../components/landing/landing-footer.tsx";

test("landing footer uses the same glass material as the navbar", () => {
  const html = renderToStaticMarkup(createElement(LandingFooter));

  assert.match(html, /<footer[^>]*bg-background\/90/);
  assert.match(html, /<footer[^>]*border-border\/70/);
  assert.match(html, /<footer[^>]*backdrop-blur-xl/);
  assert.match(html, /data-footer-content="true"[^>]*relative[^>]*z-10/);
});
