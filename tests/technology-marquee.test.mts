import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { TechnologyMarquee } from "../components/landing/technology-marquee.tsx";

test("technology marquee presents only monochrome crypto logos in a seamless loop", () => {
  const html = renderToStaticMarkup(createElement(TechnologyMarquee));

  assert.match(html, /aria-label="Crypto ecosystem"/);
  assert.match(html, /aria-hidden="true"/);
  assert.doesNotMatch(html, /The stack behind KAI|Next\.js|Supabase|Anthropic|TypeScript/);
  assert.doesNotMatch(html, /style="color:/);

  for (const brand of ["Tether", "Ethereum", "Bitcoin", "Coinbase", "Base", "WalletConnect"]) {
    assert.equal(html.match(new RegExp(`aria-label="${brand}"`, "g"))?.length, 2);
  }
});

test("each marquee copy spans the viewport so the loop cannot expose a gap", () => {
  const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
  const groupRule = css.match(/\.landing-technology-group\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(groupRule, /flex:\s*0\s+0\s+auto/);
  assert.match(groupRule, /min-width:\s*100vw/);
  assert.match(groupRule, /justify-content:\s*space-around/);
});
