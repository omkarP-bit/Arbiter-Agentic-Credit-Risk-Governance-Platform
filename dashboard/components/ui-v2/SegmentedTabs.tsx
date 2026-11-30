"use client";

import { useId } from "react";

export interface Segment {
  key: string;
  label: string;
  count?: number;
}

export function SegmentedTabs({
  tabs,
  value,
  onChange,
  ariaLabel,
}: {
  tabs: readonly Segment[];
  value: string;
  onChange: (key: string) => void;
  ariaLabel: string;
}) {
  const baseId = useId();

  const move = (delta: number) => {
    const index = tabs.findIndex((tab) => tab.key === value);
    const next = tabs[(index + delta + tabs.length) % tabs.length];
    onChange(next.key);
    document.getElementById(`${baseId}-${next.key}`)?.focus();
  };

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-1 overflow-x-auto"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          move(1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          move(-1);
        }
      }}
    >
      {tabs.map((tab) => {
        const active = tab.key === value;
        return (
          <button
            key={tab.key}
            id={`${baseId}-${tab.key}`}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(tab.key)}
            className="relative flex flex-shrink-0 items-center gap-2 px-3 pb-3 pt-2 transition-colors"
            style={{
              fontSize: 14,
              fontWeight: 600,
              color: active ? "var(--primary)" : "var(--text-muted)",
            }}
          >
            {tab.label}
            {typeof tab.count === "number" && (
              <span
                className="tabular rounded-full px-2 py-0.5 text-[11px] font-semibold"
                style={{
                  background: active ? "var(--primary-soft)" : "var(--surface-2)",
                  color: active ? "var(--primary)" : "var(--text-muted)",
                }}
              >
                {tab.count}
              </span>
            )}
            {active && (
              <span
                className="absolute inset-x-1 bottom-0"
                style={{ height: 3, borderRadius: 999, background: "var(--primary)" }}
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
