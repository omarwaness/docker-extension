import { useEffect, useMemo, useState } from 'react';
import { statsMany, volumeSizes } from '../api/docker';
import type { ContainerInfo, ContainerStats } from '../model/types';

const STATS_INTERVAL_MS = 5000;
/** `docker system df -v` measures every volume on the machine, so it runs far less often than stats. */
const VOLUMES_INTERVAL_MS = 30000;

export interface CanvasMetrics {
  /** Latest `docker stats` sample per running container ID. */
  stats: Map<string, ContainerStats>;
  /** Size per volume name, as Docker formats it. */
  volumeSizes: Map<string, string>;
}

/**
 * Calls `fetch` now and then `intervalMs` after each call finishes (not on a fixed clock, so slow
 * calls never pile up), until `key` changes or the component unmounts. A null key means don't poll.
 */
function usePoll<T>(key: string | null, intervalMs: number, fetch: () => Promise<T>, onResult: (value: T) => void) {
  useEffect(() => {
    if (key === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const value = await fetch();
        if (!cancelled) onResult(value);
      } catch (err) {
        // Keep the last sample; the next poll may well succeed.
        console.error('canvas metrics poll failed', err);
      }
      if (!cancelled) timer = setTimeout(poll, intervalMs);
    };
    poll();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // Only the key decides when to restart; fetch and onResult are recreated every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, intervalMs]);
}

/**
 * Polls CPU/RAM for the project's running containers (one `docker stats` call for all of them) and
 * the sizes of their volumes. Polling lives as long as the calling component, i.e. while the canvas is open.
 */
export function useCanvasMetrics(containers: ContainerInfo[]): CanvasMetrics {
  const [stats, setStats] = useState<Map<string, ContainerStats>>(() => new Map());
  const [sizes, setSizes] = useState<Map<string, string>>(() => new Map());

  // Joined into strings so a container list refresh with the same containers doesn't restart polling.
  const runningKey = containers
    .filter((c) => c.State === 'running')
    .map((c) => c.Id)
    .sort()
    .join(',');
  const hasVolumes = containers.some((c) => c.Mounts?.some((m) => m.Type === 'volume'));

  // Off while the canvas's CPU/RAM badges are commented out (see canvas/ContainerNode.tsx); nothing reads `stats`.
  // usePoll(runningKey || null, STATS_INTERVAL_MS, () => statsMany(runningKey.split(',')), setStats);
  usePoll(hasVolumes ? 'volumes' : null, VOLUMES_INTERVAL_MS, volumeSizes, setSizes);

  // Drop samples of containers that stopped, so their badges disappear right away.
  const visibleStats = useMemo(() => {
    if (!runningKey) return new Map<string, ContainerStats>();
    const running = new Set(runningKey.split(','));
    return new Map([...stats].filter(([id]) => running.has(id)));
  }, [stats, runningKey]);

  return useMemo(() => ({ stats: visibleStats, volumeSizes: sizes }), [visibleStats, sizes]);
}
