"use client";

import { useMemo, useState } from "react";

import { ModelCard } from "./ModelCard";
import { EmptyState } from "@/components/shared/EmptyState";
import { SearchInput } from "@/components/ui/SearchInput";
import { PillButton } from "@/components/ui-v2/PillButton";
import { SegmentedTabs } from "@/components/ui-v2/SegmentedTabs";
import type { ModelVersion } from "@/lib/types";

const STAGE_FILTERS = ["all", "Production", "Staging", "Archived"] as const;

export function ModelGrid({ models }: { models: ModelVersion[] }) {
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState<string>("all");

  const counts = useMemo(
    () => ({
      all: models.length,
      Production: models.filter((m) => m.stage === "Production").length,
      Staging: models.filter((m) => m.stage === "Staging").length,
      Archived: models.filter((m) => m.stage === "Archived").length,
    }),
    [models]
  );

  const tabs = STAGE_FILTERS.map((key) => ({
    key,
    label: key === "all" ? "All" : key,
    count: counts[key],
  }));

  const filtered = useMemo(() => {
    let result = models;
    if (stageFilter !== "all") result = result.filter((m) => m.stage === stageFilter);
    if (search) {
      const q = search.toLowerCase();
      result = result.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.description.toLowerCase().includes(q) ||
          String(m.version).includes(q)
      );
    }
    return result;
  }, [models, search, stageFilter]);

  if (models.length === 0) {
    return (
      <EmptyState
        title="No models registered"
        description="Model cards appear here after the first training run registers a model in MLflow."
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full max-w-sm">
          <SearchInput value={search} onChange={setSearch} placeholder="Search models..." />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <SegmentedTabs
            tabs={tabs}
            value={stageFilter}
            onChange={setStageFilter}
            ariaLabel="Filter models by stage"
          />
          <span className="pb-2 text-xs sm:ml-2" style={{ color: "var(--text-muted)" }}>
            {filtered.length} model{filtered.length !== 1 ? "s" : ""}
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card-v2">
          <EmptyState
            title="No matching models"
            description="Try a different search term or clear the stage filter."
            action={
              <PillButton
                onClick={() => {
                  setSearch("");
                  setStageFilter("all");
                }}
              >
                Clear filters
              </PillButton>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((model, i) => (
            <ModelCard key={`${model.name}-${model.version}`} model={model} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}
