"use client";

interface TooltipSeries {
  name?: string | number;
  value?: number | string;
  color?: string;
  dataKey?: string | number;
}

export function ChartTooltip({
  active,
  payload,
  label,
  formatter,
  suffix,
}: {
  active?: boolean;
  payload?: readonly unknown[];
  label?: unknown;
  formatter?: (value: number) => string;
  suffix?: string;
}) {
  if (!active || !payload?.length) return null;
  const series = payload as readonly TooltipSeries[];

  return (
    <div
      className="rounded-xl px-3 py-2 text-xs shadow-lg"
      style={{ background: "var(--surface)", border: "1px solid var(--border)" }}
    >
      <p className="mb-1.5 font-semibold" style={{ color: "var(--text-muted)" }}>
        {String(label ?? "")}
      </p>
      <div className="space-y-1">
        {series.map((item, i) => {
          const numeric = typeof item.value === "number" ? item.value : Number(item.value);
          const text = Number.isFinite(numeric)
            ? formatter
              ? formatter(numeric)
              : String(numeric)
            : String(item.value ?? "—");
          return (
            <p
              key={`${String(item.dataKey ?? i)}`}
              className="flex items-center gap-2"
              style={{ color: "var(--text)" }}
            >
              <span
                className="h-2 w-2 flex-shrink-0 rounded-full"
                style={{ background: item.color ?? "var(--primary)" }}
              />
              <span style={{ color: "var(--text-muted)" }}>{String(item.name ?? "")}</span>
              <span className="tabular ml-auto pl-3 font-semibold">
                {text}
                {suffix ?? ""}
              </span>
            </p>
          );
        })}
      </div>
    </div>
  );
}
