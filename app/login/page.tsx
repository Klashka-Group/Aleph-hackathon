"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SiweMessage } from "siwe";
import { getAddress } from "ethers";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";

const SEPOLIA_CHAIN_ID = 11155111;

interface EthereumProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function connect() {
    setError(null);
    const ethereum = window.ethereum;
    if (!ethereum) {
      setError("MetaMask no está instalado. Instalalo desde metamask.io para continuar.");
      return;
    }

    setPending(true);
    try {
      const accounts = (await ethereum.request({ method: "eth_requestAccounts" })) as string[];
      const rawAddress = accounts[0];
      if (!rawAddress) throw new Error("No se pudo obtener una dirección de MetaMask.");
      // SIWE's message grammar requires the EIP-55 checksummed form; MetaMask
      // returns lowercase, which fails strict ABNF parsing on the server.
      const address = getAddress(rawAddress);

      const nonceResponse = await fetch("/api/auth/nonce");
      if (!nonceResponse.ok) throw new Error("No se pudo iniciar el login.");
      const { nonce } = (await nonceResponse.json()) as { nonce: string };

      const siweMessage = new SiweMessage({
        domain: window.location.host,
        address,
        // SIWE's statement grammar only allows a restricted ASCII range (no
        // accented characters) — see @spruceid/siwe-parser's siwe-grammar.ts.
        statement: "Sign in to the AgentPay dashboard.",
        uri: window.location.origin,
        version: "1",
        chainId: SEPOLIA_CHAIN_ID,
        nonce,
      });
      const message = siweMessage.prepareMessage();

      const signature = (await ethereum.request({
        method: "personal_sign",
        params: [message, address],
      })) as string;

      const verifyResponse = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, signature }),
      });
      if (!verifyResponse.ok) {
        const payload = (await verifyResponse.json().catch(() => ({}))) as { error?: string };
        throw new Error(payload.error ?? "No se pudo verificar la firma.");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 p-8">
      <div className="flex flex-col items-center gap-2 text-center">
        <span className="text-2xl font-semibold tracking-tight">AgentPay</span>
        <p className="text-sm text-muted-foreground">Conectá tu wallet para acceder al dashboard.</p>
      </div>

      {error && (
        <Alert variant="destructive" className="max-w-sm">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Button onClick={connect} disabled={pending} size="lg">
        {pending ? "Conectando…" : "Conectar con MetaMask"}
      </Button>
    </div>
  );
}
