import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

const TONE_CLASSES: Record<string, string> = {
  primary: "border-primary/30 bg-primary/10 text-primary",
  emerald: "border-emerald-500/30 bg-emerald-500/10 text-emerald-600",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
  muted: "border-border bg-muted text-muted-foreground",
};

/** A small pill used to summarize a count at a glance — replaces a full Card when the number is the whole story. */
export function StatChip({
  icon: Icon,
  label,
  value,
  tone = "muted",
}: {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: string | number;
  tone?: keyof typeof TONE_CLASSES;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium",
        TONE_CLASSES[tone]
      )}
    >
      <Icon className="size-3" />
      {value} {label}
    </span>
  );
}
