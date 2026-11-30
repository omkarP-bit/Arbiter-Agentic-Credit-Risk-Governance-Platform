"use client";

import { AlertTriangle, Archive, Box, CheckCircle, XCircle } from "lucide-react";

export type StatusKind =
  | "promote"
  | "reject"
  | "review"
  | "production"
  | "staging"
  | "archived"
  | "neutral";

const STYLES: Record<
  StatusKind,
  { bg: string; color: string; icon: React.ComponentType<{ className?: string }>; pulse?: boolean }
> = {
  promote: { bg: "var(--success-soft)", color: "var(--success)", icon: CheckCircle },
  reject: { bg: "var(--danger-soft)", color: "var(--danger)", icon: XCircle },
  review: { bg: "var(--warning-soft)", color: "var(--warning)", icon: AlertTriangle },
  production: { bg: "var(--success-soft)", color: "var(--success)", icon: CheckCircle, pulse: true },
  staging: { bg: "var(--primary-soft)", color: "var(--primary)", icon: Box },
  archived: { bg: "var(--surface-2)", color: "var(--text-muted)", icon: Archive },
  neutral: { bg: "var(--surface-2)", color: "var(--text-muted)", icon: Box },
};

export function StatusPill({
  kind,
  label,
  className = "",
}: {
  kind: StatusKind;
  label: string;
  className?: string;
}) {
  const style = STYLES[kind];
  const Icon = style.icon;

  return (
    <span
      className={`inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ${className}`}
      style={{
        height: 28,
        background: style.bg,
        color: style.color,
      }}
    >
      {style.pulse ? (
        <span className="relative flex h-2 w-2">
          <span
            className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-50"
            style={{ background: style.color }}
          />
          <span
            className="relative inline-flex h-2 w-2 rounded-full"
            style={{ background: style.color }}
          />
        </span>
      ) : (
        <Icon className="h-3.5 w-3.5" />
      )}
      {label}
    </span>
  );
}
