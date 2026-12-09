import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadKnownProjects, saveKnownProjects } from '../model/knownProjects';
import { buildProjects, rememberProjects } from '../model/projects';
import { useContainers } from './useContainers';

/** Live projects built from the containers, plus remembered compose projects that are no longer running. */
export function useProjects() {
  const { containers, loading, error, refresh } = useContainers();
  const [known, setKnown] = useState(loadKnownProjects);
  const projects = useMemo(() => buildProjects(containers, known), [containers, known]);

  useEffect(() => {
    const next = rememberProjects(projects, known);
    if (next) {
      saveKnownProjects(next);
      setKnown(next);
    }
  }, [projects, known]);

  const forget = useCallback((id: string) => {
    setKnown((prev) => {
      const { [id]: _removed, ...rest } = prev;
      saveKnownProjects(rest);
      return rest;
    });
  }, []);

  return { projects, containers, loading, error, refresh, forget };
}
