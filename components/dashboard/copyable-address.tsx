"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyableAddress({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);

  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(address).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
      className="flex items-center gap-1.5 text-left hover:underline"
      title="Copy address"
    >
      <span>{address.slice(0, 8)}…{address.slice(-6)}</span>
      {copied ? <Check className="size-3.5 text-emerald-600" /> : <Copy className="size-3.5 text-muted-foreground" />}
    </button>
  );
}
