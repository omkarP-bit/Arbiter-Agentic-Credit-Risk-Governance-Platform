"use client";

import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";

export type KpiTone = "primary" | "success" | "danger" | "warning" | "teal" | "amber";

const TONES: Record<KpiTone, { color: string; bg: string }> = {
  primary: { color: "var(--primary)", bg: "var(--primary-soft)" },
  success: { color: "var(--success)", bg: "var(--success-soft)" },
  danger: { color: "var(--danger)", bg: "var(--danger-soft)" },
  warning: { color: "var(--warning)", bg: "var(--warning-soft)" },
  teal: { color: "var(--teal)", bg: "var(--teal-soft)" },
  amber: { color: "var(--amber)", bg: "var(--amber-soft)" },
};

export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = "primary",
  index = 0,
  hint,
  valueColor,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  tone?: KpiTone;
  index?: number;
  hint?: string;
  valueColor?: string;
}) {
  const palette = TONES[tone];

  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.3 }}
      className="card-v2 card-hover flex items-center gap-4 p-4 sm:p-5"
    >
      <div
        className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full"
        style={{ background: palette.bg, color: palette.color }}
      >
        <Icon className="h-6 w-6" />
      </div>
      <div className="min-w-0">
        <p className="truncate" style={{ fontSize: 12, fontWeight: 500, color: "var(--text-muted)" }}>
          {label}
        </p>
        <p
          className="tabular mt-0.5 leading-none"
          style={{ fontSize: 28, fontWeight: 700, color: valueColor ?? "var(--text)" }}
        >
          {value}
        </p>
        {hint && (
          <p className="mt-1 truncate" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {hint}
          </p>
        )}
      </div>
    </motion.div>
  );
}
