import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // WDK's crypto layer (via bare-node-runtime) loads native addons
  // (sodium-native) through a custom `require.addon(...)` resolver that
  // Next's build-time file tracer can't statically follow — it fails with
  // "Cannot find addon '.'" during "Collecting page data" otherwise. Marking
  // these packages external tells Next to leave them as plain `require()`
  // calls resolved by Node at runtime instead of bundling/tracing them.
  serverExternalPackages: [
    "sodium-native",
    "bare-node-runtime",
    "@tetherto/wdk",
    "@tetherto/wdk-cli",
    "@tetherto/wdk-wallet",
    "@tetherto/wdk-wallet-evm",
  ],
};

export default nextConfig;
