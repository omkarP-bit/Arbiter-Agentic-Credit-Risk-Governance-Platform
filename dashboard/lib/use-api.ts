"use client";

import { useCallback, useEffect, useState } from "react";

interface ApiPayload {
  error?: string;
}

/**
 * Small client-side fetch hook for the dashboard's real data routes.
 *
 * `error` carries either a hard transport failure or a soft warning returned by
 * the route (for example "MLflow unreachable"). Callers can still render
 * `data` alongside a warning banner.
 */
export function useApiData<T extends ApiPayload>(url: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(url, { cache: "no-store" });
      const payload = (await res.json()) as T;
      if (!res.ok) {
        throw new Error(payload?.error || `Request failed (${res.status})`);
      }
      setData(payload);
      setError(payload?.error ?? null);
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Request failed");
    } finally {
      setLoading(false);
    }
  }, [url]);

  useEffect(() => {
    void load();
  }, [load]);

  return { data, error, loading, reload: load };
}
