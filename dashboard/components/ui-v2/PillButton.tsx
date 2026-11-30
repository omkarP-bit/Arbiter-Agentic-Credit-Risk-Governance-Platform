"use client";

import type { ReactNode } from "react";

export function PillButton({
  children,
  onClick,
  href,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  href?: string;
  className?: string;
}) {
  const style = {
    height: 36,
    border: "1px solid var(--primary)",
    color: "var(--primary)",
  } as const;

  const classes =
    `inline-flex items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold transition-colors ` +
    `hover:bg-[var(--primary-soft)] ${className}`;

  if (href) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={classes} style={style}>
        {children}
      </a>
    );
  }

  return (
    <button type="button" onClick={onClick} className={classes} style={style}>
      {children}
    </button>
  );
}
