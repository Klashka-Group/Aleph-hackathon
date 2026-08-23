import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingNavbar } from "../components/landing/landing-navbar.tsx";

test("landing navbar exposes the approved navigation and dashboard action", () => {
  const html = renderToStaticMarkup(createElement(LandingNavbar));

  assert.match(html, /<nav[^>]*aria-label="Main navigation"/);
  assert.match(html, /aria-label="KAI home"[^>]*href="\/"/);
  assert.match(html, /href="#how-it-works"[^>]*>How it works</);
  assert.match(html, /href="#guardrails"[^>]*>Guardrails</);
  assert.match(html, /href="#wdk"[^>]*>Built with WDK</);
  assert.match(
    html,
    /<a[^>]*target="_blank"[^>]*rel="noopener noreferrer"[^>]*href="\/dashboard"[^>]*>Launch dashboard/
  );
});

test("landing navbar provides a keyboard-accessible mobile menu", () => {
  const html = renderToStaticMarkup(createElement(LandingNavbar));

  assert.match(html, /<details/);
  assert.match(html, /<summary[^>]*aria-label="Open navigation menu"/);
  assert.match(html, /<span[^>]*class="sr-only"[^>]*>Navigation menu<\/span>/);
});

test("landing logo is an inline SVG that can animate without clipping", () => {
  const html = renderToStaticMarkup(createElement(LandingNavbar));

  assert.match(html, /<svg[^>]*viewBox="0 0 722 327"/);
  assert.match(html, /data-logo-path="true"/);
  assert.match(html, /fill="#6437BD"/);
  assert.match(html, /stroke: #A855F7/);
  assert.doesNotMatch(html, /stroke: #6437BD/);
  assert.doesNotMatch(html, /<img[^>]*src="\/logo\.svg"/);
});
