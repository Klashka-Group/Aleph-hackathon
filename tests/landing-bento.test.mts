import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LandingBento } from "../components/landing/landing-bento.tsx";

test("landing bento presents the four capabilities as a layered financial control surface", () => {
  const html = renderToStaticMarkup(createElement(LandingBento));

  assert.match(html, /id="how-it-works"/);
  assert.match(html, /data-bento-content="true"/);
  assert.match(html, /70% remaining/i);
  assert.match(html, /Daily cap/);
  assert.match(html, /Demo preview/i);
  assert.equal(html.match(/data-audit-event="true"/g)?.length, 5);
  assert.doesNotMatch(html, /Policy engine|Online · enforcing limits/i);
  for (const capability of ["x402 payments", "Guardrails", "Human approval", "Audit trail"]) {
    assert.match(html, new RegExp(capability, "i"));
  }
});
