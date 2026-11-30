"use client";

import type { ReactNode } from "react";
import { motion } from "framer-motion";

export function PageHeader({
  overline,
  title,
  subtitle,
  action,
}: {
  overline: string;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <motion.p
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          className="uppercase"
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: "0.14em",
            color: "var(--text-muted)",
          }}
        >
          {overline}
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.03 }}
          className="mt-1"
          style={{ fontSize: 28, fontWeight: 700, color: "var(--text)", lineHeight: 1.2 }}
        >
          {title}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.06 }}
          className="mt-1.5"
          style={{ fontSize: 14, color: "var(--text-muted)" }}
        >
          {subtitle}
        </motion.p>
      </div>
      {action}
    </div>
  );
}
