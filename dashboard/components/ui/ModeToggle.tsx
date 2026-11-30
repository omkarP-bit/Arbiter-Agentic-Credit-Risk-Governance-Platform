"use client";

import { motion } from "framer-motion";
import { Activity, Table2 } from "lucide-react";
import { useMode } from "@/lib/mode-context";

export function ModeToggle() {
  const { mode, toggle } = useMode();

  return (
    <motion.button
      type="button"
      whileHover={{ scale: 1.03 }}
      whileTap={{ scale: 0.97 }}
      onClick={toggle}
      className="flex items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors"
      style={{
        height: 40,
        background: "var(--surface)",
        color: "var(--text-secondary)",
        border: "1px solid var(--border)",
      }}
    >
      <motion.span
        key={mode}
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.15 }}
        className="flex items-center gap-2"
      >
        {mode === "telemetry" ? (
          <Activity className="h-4 w-4" style={{ color: "var(--primary)" }} />
        ) : (
          <Table2 className="h-4 w-4" style={{ color: "var(--primary)" }} />
        )}
        <span className="hidden sm:inline">{mode === "telemetry" ? "Telemetry" : "Auditor"}</span>
      </motion.span>
    </motion.button>
  );
}
