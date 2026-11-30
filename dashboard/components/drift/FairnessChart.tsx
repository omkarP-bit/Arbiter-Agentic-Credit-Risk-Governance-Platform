"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ReferenceLine,
} from "recharts";

import { EmptyState } from "@/components/shared/EmptyState";
import { ChartTooltip } from "@/components/ui-v2/ChartTooltip";
import { Shield } from "lucide-react";
import type { DriftSnapshot } from "@/lib/types";

export function FairnessChart({ snapshots }: { snapshots: DriftSnapshot[] }) {
  const chartData = useMemo(() => {
    const sorted = [...snapshots].sort(
      (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
    );
    const dates = sorted.map((s) => new Date(s.created_at));
    // Several pipeline runs on the same day would otherwise produce
    // indistinguishable x-axis labels, so fall back to time-of-day.
    const sameDay = new Set(dates.map((d) => d.toDateString())).size < dates.length;
    return sorted.map((s, i) => ({
      date: sameDay
        ? dates[i].toLocaleTimeString("en-US", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: false,
          })
        : dates[i].toLocaleDateString("en-US", { month: "short", day: "numeric" }),
      DPD: s.demographic_parity_diff,
      EOD: s.equalized_odds_diff,
    }));
  }, [snapshots]);

  if (snapshots.length === 0) {
    return (
      <EmptyState
        title="No fairness data yet"
        description="Fairness metrics appear after the first governance pipeline run."
        icon={Shield}
      />
    );
  }

  const maxValue = Math.max(
    0.1,
    ...chartData.map((d) => Math.max(d.DPD, d.EOD))
  );
  const upper = Math.min(1, Math.ceil((maxValue + 0.02) * 100) / 100);

  return (
    <figure aria-label="Fairness chart: demographic parity and equalized odds differences per evaluation, against a 0.10 threshold.">
      <p className="sr-only">
        {`${chartData.length} evaluations. Latest demographic parity difference ${chartData[
          chartData.length - 1
        ].DPD.toFixed(4)}, equalized odds difference ${chartData[chartData.length - 1].EOD.toFixed(4)}.`}
      </p>
      <ResponsiveContainer width="100%" height={300}>
        <BarChart
          data={chartData}
          margin={{ top: 28, right: 24, left: -16, bottom: 0 }}
          barGap={6}
        >
          <CartesianGrid strokeDasharray="4 4" stroke="var(--border)" vertical={false} />
          <XAxis
            dataKey="date"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--text-muted)" }}
            dy={6}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "var(--text-muted)" }}
            domain={[0, upper]}
          />
          <Tooltip
            content={<ChartTooltip formatter={(v) => v.toFixed(4)} />}
            cursor={{ fill: "var(--surface-2)" }}
          />
          <Legend
            verticalAlign="top"
            align="right"
            iconType="circle"
            iconSize={8}
            wrapperStyle={{ fontSize: 12, color: "var(--text-muted)", paddingBottom: 8 }}
          />
          <ReferenceLine
            y={0.1}
            stroke="var(--danger)"
            strokeDasharray="4 4"
            label={{
              value: "Threshold 0.10",
              position: "insideTopRight",
              fontSize: 10,
              fill: "var(--danger)",
            }}
          />
          <Bar dataKey="DPD" name="DPD" fill="var(--primary)" radius={[8, 8, 0, 0]} barSize={14} />
          <Bar dataKey="EOD" name="EOD" fill="var(--amber)" radius={[8, 8, 0, 0]} barSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </figure>
  );
}
