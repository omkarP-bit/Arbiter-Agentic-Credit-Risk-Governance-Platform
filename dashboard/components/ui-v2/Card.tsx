"use client";

import type { HTMLAttributes, ReactNode } from "react";

export function Card({ className = "", children, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card-v2 ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 style={{ fontSize: 20, fontWeight: 600, color: "var(--text)" }}>{children}</h2>
      {action}
    </div>
  );
}
