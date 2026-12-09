import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, listContainers, watchContainerEvents } from '../api/docker';
import type { ContainerInfo } from '../model/types';

/** Loads all containers and keeps them up to date via `docker events`. */
export function useContainers() {
  const [containers, setContainers] = useState<ContainerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const debounce = useRef<ReturnType<typeof setTimeout>>();

  const refresh = useCallback(async () => {
    try {
      setContainers(await listContainers());
      setError(undefined);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const stop = watchContainerEvents(() => {
      clearTimeout(debounce.current);
      debounce.current = setTimeout(refresh, 300);
    });
    return () => {
      clearTimeout(debounce.current);
      stop();
    };
  }, [refresh]);

  return { containers, loading, error, refresh };
}
