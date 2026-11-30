"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";
import { Inbox } from "lucide-react";

export function EmptyState({
  title = "No data yet",
  description = "Data will appear here once the governance pipeline runs.",
  icon: Icon = Inbox,
  action,
}: {
  title?: string;
  description?: string;
  icon?: React.ComponentType<{ className?: string }>;
  action?: ReactNode;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35 }}
      className="flex flex-col items-center justify-center px-4 py-16"
    >
      <div
        className="mb-5 flex h-16 w-16 items-center justify-center rounded-full"
        style={{ background: "var(--primary-soft)", color: "var(--primary)" }}
      >
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="mb-1.5 text-lg font-semibold" style={{ color: "var(--text)" }}>
        {title}
      </h3>
      <p className="max-w-md text-center text-sm" style={{ color: "var(--text-muted)" }}>
        {description}
      </p>
      {action && <div className="mt-4">{action}</div>}
    </motion.div>
  );
}
