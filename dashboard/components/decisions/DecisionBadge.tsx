"use client";

import { StatusPill, type StatusKind } from "@/components/ui-v2/StatusPill";

const MAP: Record<string, { kind: StatusKind; label: string }> = {
  promote: { kind: "promote", label: "Promote" },
  reject: { kind: "reject", label: "Reject" },
  human_review: { kind: "review", label: "Review" },
};

export function DecisionBadge({ decision }: { decision: string }) {
  const entry = MAP[decision] ?? MAP.human_review;
  return <StatusPill kind={entry.kind} label={entry.label} />;
}
