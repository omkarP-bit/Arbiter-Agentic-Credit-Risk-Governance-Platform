"use client";

import { useMemo } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

import { EmptyState } from "@/components/shared/EmptyState";
import { ChartTooltip } from "@/components/ui-v2/ChartTooltip";
import { TrendingUp } from "lucide-react";
import type { DriftSnapshot } from "@/lib/types";

export function DriftChart({ snapshots }: { snapshots: DriftSnapshot[] }) {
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
      fullDate: dates[i].toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: false,
      }),
      drifted: s.num_drifted,
    }));
  }, [snapshots]);

  if (snapshots.length === 0) {
    return (
      <EmptyState
        title="No drift data yet"
        description="Charts populate after the first governance pipeline run."
        icon={TrendingUp}
      />
    );
  }

  const latest = chartData[chartData.length - 1];

  return (
    <figure aria-label="Drift chart: number of drifted features per evaluation, oldest to newest.">
      <p className="sr-only">
        {`${chartData.length} evaluations. Latest: ${latest.drifted} drifted feature${
          latest.drifted === 1 ? "" : "s"
        } on ${latest.fullDate}.`}
      </p>
      <ResponsiveContainer width="100%" height={300}>
        <AreaChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="driftGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="var(--primary)" stopOpacity={0.24} />
              <stop offset="95%" stopColor="var(--primary)" stopOpacity={0} />
            </linearGradient>
          </defs>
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
            allowDecimals={false}
            domain={[0, "dataMax + 1"]}
          />
          <Tooltip content={<ChartTooltip suffix=" features" />} cursor={{ stroke: "var(--border)" }} />
          <Area
            type="monotone"
            dataKey="drifted"
            name="Drifted"
            stroke="var(--primary)"
            fill="url(#driftGradient)"
            strokeWidth={3}
            dot={false}
            activeDot={{ r: 5, fill: "var(--primary)", stroke: "var(--surface)", strokeWidth: 2 }}
            animationDuration={600}
          />
        </AreaChart>
      </ResponsiveContainer>
    </figure>
  );
}
