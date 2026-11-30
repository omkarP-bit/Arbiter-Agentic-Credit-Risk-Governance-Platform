"use client";

import { motion } from "framer-motion";
import { AlertTriangle } from "lucide-react";

export function ErrorState({
  title = "Something went wrong",
  description = "Failed to load data. Please try again.",
  onRetry,
}: {
  title?: string;
  description?: string;
  onRetry?: () => void;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.97 }}
      animate={{ opacity: 1, scale: 1 }}
      className="flex flex-col items-center justify-center px-4 py-16"
    >
      <div
        className="mb-5 flex h-16 w-16 items-center justify-center rounded-full"
        style={{ background: "var(--danger-soft)", color: "var(--danger)" }}
      >
        <AlertTriangle className="h-7 w-7" />
      </div>
      <h3 className="mb-1.5 text-lg font-semibold" style={{ color: "var(--text)" }}>
        {title}
      </h3>
      <p className="mb-4 max-w-md text-center text-sm" style={{ color: "var(--text-muted)" }}>
        {description}
      </p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full px-5 py-2.5 text-sm font-semibold text-white transition-opacity hover:opacity-90"
          style={{ background: "var(--primary)" }}
        >
          Try again
        </button>
      )}
    </motion.div>
  );
}
